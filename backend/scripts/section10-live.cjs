"use strict";
// Read-only live probe: creates a DISPOSABLE draft from a source syllabus,
// optionally blanks named fields, runs generation against a backend, prints
// the proposal. Never applies; never mutates the source.

const crypto = require("node:crypto");
const API = process.env.QA_API_ROOT || "http://localhost:5001";
const SOURCE_ID = process.env.SOURCE;
const EMAIL = process.env.QA_EMAIL || "qa-instructor@cspc.edu.ph";
const PASSWORD = process.env.QA_PASSWORD || "QAPassword123!";
const MODE = process.env.MODE || "full";
const INCLUDE = process.env.INCLUDE ? process.env.INCLUDE.split(",").map(s => s.trim()).filter(Boolean) : undefined;
const INSTRUCTION = process.env.INSTRUCTION;
const POLL_MS = 2500;
const JOB_TIMEOUT_MS = Number(process.env.JOB_TIMEOUT_MS || 8 * 60 * 1000);

let cookie = "";
async function signIn() {
  const response = await fetch(`${API}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!response.ok) throw new Error(`sign-in failed ${response.status}: ${(await response.text()).slice(0, 200)}`);
  cookie = response.headers.getSetCookie().map(v => v.split(";")[0]).join("; ");
}
async function request(endpoint, body, method = body === undefined ? "GET" : "POST") {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch(API + endpoint, {
      method,
      headers: { "content-type": "application/json", cookie, origin: "http://localhost:3000" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = response.headers.getSetCookie?.() ?? [];
    if (setCookies.length) cookie = setCookies.map(v => v.split(";")[0]).join("; ");
    const payload = await response.json().catch(() => ({}));
    if (response.status === 401 && attempt === 0) { await signIn(); continue; }
    if (!response.ok) { const e = new Error(`HTTP ${response.status}: ${JSON.stringify(payload).slice(0, 1500)}`); e.status = response.status; throw e; }
    return payload;
  }
}

function blank(contents, specs) {
  for (const spec of specs) {
    if (!spec) continue;
    if (spec.includes(".")) { const [section, key] = spec.split("."); const row = Number(key); if (Number.isNaN(row)) { if (Array.isArray(contents[section])) contents[section].forEach(r => { if (r && key in r) r[key] = ""; }); else contents[spec] = ""; } else if (Array.isArray(contents[section]) && contents[section][row]) { const [field] = Object.keys(contents[section][row]).filter(k => !k.startsWith("_")); if (field) contents[section][row][field] = ""; } }
    else contents[spec] = Array.isArray(contents[spec]) ? [] : "";
  }
}

(async () => {
  if (!SOURCE_ID) throw new Error("SOURCE id required");
  await signIn();
  const source = await request(`/api/v1/syllabus/${SOURCE_ID}`);
  // EXISTING=<draft id> reuses a draft instead of creating one, so a two-step
  // flow (generate, apply, then edit the saved result) can be walked as a user
  // would. Drafts are never deleted by this probe; the cleanup line is a hint.
  let draftId = process.env.EXISTING;
  if (!draftId) {
    let created;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const year = crypto.randomInt(3000, 9000);
      try {
        created = await request("/api/v1/syllabus/draft", { courseId: source.courseId, curriculumId: source.curriculumId, templateId: source.template.id,
          academicYear: `${year}-${year + 1}`, semester: source.semester, yearLevel: source.yearLevel,
          selectedProgramOutcomeIds: source.selectedProgramOutcomeIds, selectedProgramOutcomes: source.selectedProgramOutcomes, choiceSelections: source.choiceSelections });
        break;
      } catch (e) { if (e.status !== 409 || attempt === 9) throw e; }
    }
    draftId = created?.resources?.id ?? created?.id;
  }
  if (!draftId) throw new Error("Draft creation did not return an id");
  let draft = await request(`/api/v1/syllabus/${draftId}`);
  const specs = process.env.BLANK ? process.env.BLANK.split(",").map(s => s.trim()).filter(Boolean) : [];
  const seedContents = !process.env.EXISTING || specs.length > 0;
  if (seedContents) {
    const contents = { ...(draft.contents ?? {}), ...(process.env.COPY_SOURCE === "0" || process.env.EXISTING ? {} : structuredClone(source.contents ?? {})) };
    delete contents._revisionMeta;
    blank(contents, specs);
    await request(`/api/v1/syllabus/${draftId}`, { contents, expectedUpdatedAt: draft.updatedAt }, "PATCH");
    draft = await request(`/api/v1/syllabus/${draftId}`);
  }
  console.log(`DISPOSABLE draft ${draftId} blanked=${JSON.stringify(specs)} existing=${Boolean(process.env.EXISTING)} mode=${MODE}${INCLUDE ? ` include=${INCLUDE}` : ""} instruction=${INSTRUCTION === undefined ? "(empty)" : JSON.stringify(INSTRUCTION)}`);

  const gen = await request("/api/v1/ai/generate-syllabus", { syllabusId: draft.id, mode: MODE, includeKeys: INCLUDE, currentContents: draft.contents,
    instruction: INSTRUCTION, withBookLookup: true, standardsRevision: draft.standardsSnapshot?.revision, baseUpdatedAt: draft.updatedAt, requestId: crypto.randomUUID() });
  let job; const startedAt = Date.now();
  for (;;) { job = await request(`/api/v1/ai/generate-syllabus/${gen.jobId}`);
    if (["done", "failed"].includes(job.status)) break;
    if (Date.now() - startedAt > JOB_TIMEOUT_MS) { console.log("TIMEOUT"); break; }
    await new Promise(r => setTimeout(r, POLL_MS));
  }

  const proposal = job.result?.proposal ?? job.proposal ?? null;
  console.log(`RESULT status=${job.status} mode=${job.result?.mode} noChanges=${!!job.result?.noChanges} clarify=${!!(job.requiresClarification || job.result?.requiresClarification)} seconds=${((Date.now() - startedAt) / 1000).toFixed(0)}`);
  // Cell-level verdict against the pre-run draft: an authored cell that comes
  // back changed is a rewrite, which is what delta routing must make impossible.
  const before = draft.contents ?? {};
  const after = job.result?.suggestion ?? {};
  const structure = (source.template?.structure?.loops ?? []).concat(source.template?.structure?.variables ?? []);
  for (const key of Object.keys(after)) {
    const entry = structure.find(item => item.name === key);
    const rewritten = [];
    let identical = 0; let filled = 0;
    if (Array.isArray(after[key])) {
      const fields = (entry?.fields ?? []).map(field => field.name);
      after[key].forEach((row, index) => {
        const previous = Array.isArray(before[key]) ? before[key][index] : undefined;
        for (const field of fields) {
          const was = String(previous?.[field] ?? "").trim(); const now = String(row?.[field] ?? "").trim();
          if (!was && now) filled += 1;
          else if (was && was !== now) rewritten.push(`${key}[${index}].${field}: "${was.slice(0, 40)}"`);
          else if (was) identical += 1;
        }
      });
    } else {
      const was = String(before[key] ?? "").trim(); const now = String(after[key] ?? "").trim();
      if (!was && now) filled = 1; else if (was && was !== now) rewritten.push(`${key}: rewritten`); else if (was) identical = 1;
    }
    console.log(`CELLS ${key} preserved=${identical} filled=${filled} rewritten=${rewritten.length}${rewritten.length ? ` -> ${rewritten.join(" | ").slice(0, 400)}` : ""}`);
  }
  // Recency evidence: the years a reference refresh actually produced.
  for (const [key, value] of Object.entries(after)) {
    if (typeof value === "string" && /reference/i.test(key)) {
      const years = [...value.matchAll(/\b(?:19|20)\d{2}\b/g)].map(match => match[0]);
      console.log(`REF_YEARS ${key} ${JSON.stringify([...new Set(years)])}`);
    }
  }
  if (job.error || job.result?.message) console.log("MESSAGE", String(job.error ?? job.result.message).slice(0, 1600));
  if (job.result?.clarificationPrompt) console.log("CLARIFICATION", job.result.clarificationPrompt.slice(0, 300));
  for (const g of proposal?.groups ?? []) {
    if (g.authorization?.mode !== "document_operations") continue;
    const values = g.changes?.values ?? [];
    console.log(`OPS ${g.targetSection} kinds=${JSON.stringify((g.authorization.operations ?? []).map(o => o.kind))} values=${values.length}`);
    for (const value of values) console.log(`  VALUE ${JSON.stringify(typeof value.value === "string" ? value.value : value.value?.text ?? value.value).slice(0, 220)}`);
  }
  console.log("GROUPS", JSON.stringify((proposal?.groups ?? []).map(g => ({ section: g.targetSection, operation: g.operation, authMode: g.authorization?.mode,
    changed: g.targetSection in (job.result?.suggestion ?? {}) ? (Array.isArray(job.result.suggestion[g.targetSection]) ? `${job.result.suggestion[g.targetSection].length} rows` : "text") : "(none)" })), null, 1));
  // Opt-in: accept everything the proposal contains, the way the review screen's
  // "accept remaining" does, and report what the draft looks like afterwards. The
  // draft is disposable, so this never touches the source syllabus.
  if (process.env.APPLY === "1" && proposal?.proposalId) {
    const groupIds = (proposal.groups ?? []).map(group => group.id);
    const applied = await request(`/api/v1/syllabus/${draftId}/ai-updates/${proposal.proposalId}/apply`, { groupIds });
    console.log(`APPLIED groups=${groupIds.length} message=${JSON.stringify(applied?.message ?? null)}`);
    const measure = value => Array.isArray(value) ? `${value.length} rows` : `${String(value ?? "").length} chars`;
    for (const key of [...new Set((proposal.groups ?? []).map(group => group.targetSection))]) {
      console.log(`APPLIED_CELLS ${key} before=${measure(draft.contents?.[key])} after=${measure(applied?.contents?.[key])}`);
    }
  }
  if (process.env.DEBUG_HASH === "1") {
    const { hashSectionContent } = require("../src/modules/ai/generation/proposal-service");
    for (const group of proposal?.groups ?? []) {
      const deps = group.baseline?.dependencyHashes ?? {};
      const compare = Object.fromEntries(Object.entries(deps).map(([key, value]) =>
        [key, { captured: value, draftNow: hashSectionContent(draft.contents?.[key]), same: value === hashSectionContent(draft.contents?.[key]) }]));
      console.log(`HASH ${group.targetSection} targetSame=${group.baseline?.targetHash === hashSectionContent(draft.contents?.[group.targetSection])} deps=${JSON.stringify(compare)}`);
    }
  }
  console.log("LEDGER", JSON.stringify(proposal?.unfulfilledFacets ?? proposal?.metadata?.unfulfilledFacets ?? job.result?.unfulfilledFacets ?? []).slice(0, 600));
  console.log(`CLEANUP: DELETE /api/v1/syllabus/ [${draftId}]`);
})().catch(e => { console.error("ERROR", e.message); process.exit(1); });
