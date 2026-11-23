"use strict";
// Edit-normalization live matrix — 8 runs, disposable DRAFT clones only.
// No applies to source or user drafts. withBookLookup:false.
require("dotenv").config({ path: require("path").join(__dirname, "../../backend/.env") });
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const OUT = __dirname;
const APP_ROOT = path.resolve(OUT, "..", "..");
const BASE_URL = process.env.LIVE_BASE || "http://localhost:5000";
const JAR = process.env.COOKIE_JAR || "/tmp/opencode/edit-normalization/cookies.txt";
const clones = JSON.parse(fs.readFileSync(path.join(OUT, "clones.json"), "utf8"));
const cookie = () => fs.readFileSync(JAR, "utf8").trim();

function refreshLogin() {
  execFileSync("node", ["test-records/tools/refresh-login.mjs"], {
    cwd: APP_ROOT,
    env: { ...process.env, COOKIE_JAR: JAR, API_BASE_URL: BASE_URL, QA_BASE_URL: "http://localhost:3000" },
    stdio: "ignore",
  });
}
async function api(pathname, options = {}) {
  const headers = { ...(options.headers ?? {}), Cookie: cookie() };
  let r = await fetch(`${BASE_URL}${pathname}`, { ...options, headers });
  let text = await r.text();
  if (/Unauthorized|Forbidden/.test(text)) {
    refreshLogin();
    headers.Cookie = cookie();
    r = await fetch(`${BASE_URL}${pathname}`, { ...options, headers });
    text = await r.text();
  }
  return { response: r, text };
}
const save = (name, data) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 2));
const exists = (name) => fs.existsSync(path.join(OUT, name));
const hash = (v) => crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex");
const plain = (v) => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const liCount = (v) => (String(v ?? "").match(/<li[\s>]/gi) ?? []).length;
const hasOl = (v) => /<ol[\s>]/i.test(String(v ?? ""));

const GAD_RE = /\bGAD\b|gender and development|gender[- ]responsive/i;
const AI_RE = /\bresponsible (?:use of )?(?:artificial intelligence|AI)\b|\bAI ethics\b|responsible AI/i;

const INSTR = {
  gadPost: "Integrate GAD (Gender and Development) perspectives into the learning plan without changing existing topics.",
  raiPost: "Add responsible AI use and AI ethics to the learning plan without changing existing topics.",
  topicOnly: "Reword the Week 2 topic in the learning plan. Leave the desired learning outcomes, every other week, and every other cell byte-for-byte unchanged.",
  addOutcome: "Add one more measurable desired learning outcome to Week 2 of the learning plan. Do not change any other cell.",
  delOutcome: "Remove the last desired learning outcome from Week 2 of the learning plan. Do not change any other cell.",
  appendWeek: "Append a new Week 14 row to the learning plan with a topic and three measurable desired learning outcomes.",
  lpOutline: "Integrate responsible AI use into Week 6 of the learning plan and keep the course outline in sync with that week.",
  sdgOnly: "In the Introduction to Computing learning plan, set the topic SDGs of Week 6 to SDG4 and SDG8. Keep the existing topic text and every other cell byte-for-byte unchanged.",
};

const SPECS = [
  { tag: "L1", label: "post-accept GAD edit — DLO <ol> preserved", mode: "segment", includeKeys: ["learning_plan"], instruction: INSTR.gadPost, apply: true },
  { tag: "L2", label: "post-accept Responsible-AI edit — <ol> preserved", mode: "segment", includeKeys: ["learning_plan"], instruction: INSTR.raiPost, apply: true },
  { tag: "L3", label: "reword a topic — DLO byte-identical", mode: "segment", includeKeys: ["learning_plan"], instruction: INSTR.topicOnly, apply: true },
  { tag: "L4", label: "add an outcome — <ol> grows", mode: "segment", includeKeys: ["learning_plan"], instruction: INSTR.addOutcome, apply: true },
  { tag: "L5", label: "delete an outcome — <ol> shrinks", mode: "segment", includeKeys: ["learning_plan"], instruction: INSTR.delOutcome, apply: true },
  { tag: "L6", label: "append a new week/row — <ol>", mode: "segment", includeKeys: ["learning_plan"], instruction: INSTR.appendWeek, apply: true },
  { tag: "L7", label: "LP + outline edit — outline sync + <ol>", mode: "segment", includeKeys: ["learning_plan", "course_outline"], instruction: INSTR.lpOutline, apply: true },
  { tag: "L8", label: "SDG-only + Week 1 + CO-free DLO invariants", mode: "segment", includeKeys: ["learning_plan"], instruction: INSTR.sdgOnly, apply: true },
];

function extractGroups(final) {
  const proposal = final?.result?.proposal ?? final?.proposal ?? {};
  const groups = proposal.groups ?? [];
  const operations = [];
  for (const g of groups) {
    const c = g.changes ?? {};
    if (Array.isArray(c.values)) operations.push({ group: g.id, section: g.targetSection, kind: g.operation, count: c.values.length, ids: c.values.map((v) => v.operationId).filter(Boolean), kinds: c.values.map((v) => v.id ?? null) });
    else if (Array.isArray(c)) operations.push({ group: g.id, section: g.targetSection, kind: g.operation, count: c.length });
    else operations.push({ group: g.id, section: g.targetSection, kind: g.operation, count: 0, keys: Object.keys(c) });
  }
  return { proposal, groups, operations };
}

function weekKey(s) {
  const m = plain(s).match(/(?:^|\b)weeks?\s*([0-9]{1,2})\s*(?:[-–]\s*([0-9]{1,2}))?/i);
  return m ? `${m[1]}${m[2] ? "-" + m[2] : ""}` : null;
}
function dloBeforeAfter(before, after) {
  const b = Array.isArray(before?.learning_plan) ? before.learning_plan : [];
  const a = Array.isArray(after?.learning_plan) ? after.learning_plan : [];
  const out = [];
  for (let i = 0; i < Math.max(b.length, a.length); i++) {
    const bh = String(b[i]?.desired_learning_outcomes ?? "");
    const ah = String(a[i]?.desired_learning_outcomes ?? "");
    const changed = hash(b[i] ?? null) !== hash(a[i] ?? null);
    if (!changed && bh === ah) continue;
    out.push({
      row: i + 1, week: plain(a[i]?.time_frame ?? b[i]?.time_frame ?? null), rowChanged: changed,
      beforeHtml: bh, afterHtml: ah,
      before: { hasOl: hasOl(bh), li: liCount(bh) }, after: { hasOl: hasOl(ah), li: liCount(ah) },
      dloByteIdentical: bh === ah,
    });
  }
  return out;
}
function invariants(contents) {
  const lp = Array.isArray(contents?.learning_plan) ? contents.learning_plan : [];
  const co = Array.isArray(contents?.course_outline) ? contents.course_outline : [];
  const w1 = lp.find((r) => weekKey(r?.time_frame)?.split("-")[0] === "1") ?? lp[0];
  const w1text = plain(w1?.content_area);
  const dlo = lp.map((r) => String(r?.desired_learning_outcomes ?? ""));
  return {
    week1: {
      present: Boolean(w1),
      vmgo: /\bVMGO\b|vision,?\s+mission|vision and mission/i.test(w1text),
      overview: /course overview|course requirements|course description|subject requirements/i.test(w1text),
      grading: /grading system|classroom polic|class policies/i.test(w1text),
      orientation: /orientation/i.test(w1text),
    },
    dlo: {
      rows: lp.length,
      withOl: dlo.filter(hasOl).length,
      careParagraphs: dlo.filter((v) => /^<p>N\/A<\/p>$/.test(v)).length,
      withCoCode: dlo.filter((v) => /\bCO\s?\d+/i.test(plain(v))).length,
    },
    outline: { rows: co.length, withGad: co.filter((r) => GAD_RE.test(plain(r?.learning_content))).length, withAi: co.filter((r) => AI_RE.test(plain(r?.learning_content))).length },
  };
}

async function getDraft(id) {
  const { response, text } = await api(`/api/v1/syllabus/${id}`);
  if (!response.ok) throw new Error(`GET draft ${id}: ${response.status} ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

async function generate(spec) {
  const prefix = `${spec.tag}-RUN`;
  const meta = clones[spec.tag];
  const draft = await getDraft(meta.cloneId);
  const contents = JSON.parse(JSON.stringify(draft.contents ?? {}));
  const payload = {
    syllabusId: meta.cloneId, mode: spec.mode, instruction: spec.instruction,
    withBookLookup: false, exclusiveBooks: false,
    requestId: `editnorm-${spec.tag}-${Date.now()}`,
    baseUpdatedAt: draft.updatedAt, standardsRevision: draft.standardsRevision,
    includeKeys: spec.includeKeys, currentContents: contents,
    contextSections: Object.fromEntries(Object.entries(contents).filter(([k]) => !spec.includeKeys.includes(k) && !k.startsWith("_"))),
  };
  save(`${prefix}-payload.json`, { label: spec.label, instruction: spec.instruction, mode: spec.mode, includeKeys: spec.includeKeys, payload });
  save(`${prefix}-before-contents.json`, contents);

  const submitResult = await api("/api/v1/ai/generate-syllabus", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const submit = JSON.parse(submitResult.text);
  save(`${prefix}-submit.json`, { http: submitResult.response.status, ...submit });
  const rec = { tag: spec.tag, label: spec.label, cloneId: meta.cloneId, mode: spec.mode, includeKeys: spec.includeKeys,
    instruction: spec.instruction, jobId: submit.jobId ?? null, submitHttp: submitResult.response.status };
  if (!submit.jobId) { rec.terminal = "submit-failed"; rec.error = JSON.stringify(submit).slice(0, 400); save(`${prefix}-analysis.json`, rec); return rec; }

  const deadline = Date.now() + 13 * 60 * 1000;
  let final = null, polls = 0;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 5000));
    final = JSON.parse((await api(`/api/v1/ai/generate-syllabus/${submit.jobId}`)).text);
    polls++;
    if (["done", "failed", "cancelled", "canceled"].includes(final.status)) break;
  }
  save(`${prefix}-poll.json`, final);
  const { proposal, groups, operations } = extractGroups(final);
  rec.polls = polls;
  rec.terminal = final?.status ?? "unknown";
  rec.reasonCode = final?.reasonCode ?? null;
  rec.error = String(final?.error ?? "").slice(0, 400);
  rec.proposalId = proposal.proposalId ?? null;
  rec.groups = groups;
  rec.operations = operations;

  if (spec.apply && proposal.proposalId && rec.terminal === "done") {
    const applyBody = { groupIds: groups.map((g) => g.id).filter(Boolean), rejectedGroupIds: [], fieldDecisions: undefined, operationDecisions: undefined };
    save(`${prefix}-apply-request.json`, { url: `/api/v1/syllabus/${meta.cloneId}/ai-updates/${proposal.proposalId}/apply`, ...applyBody });
    const ar = await api(`/api/v1/syllabus/${meta.cloneId}/ai-updates/${proposal.proposalId}/apply`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(applyBody) });
    const applied = { http: ar.response.status, ...JSON.parse(ar.text) };
    save(`${prefix}-apply-response.json`, applied);
    rec.apply = { http: applied.http, ok: applied.http === 200, updatedAt: applied.updatedAt ?? null, message: String(applied.message ?? "").slice(0, 200) };
    const after = await getDraft(meta.cloneId);
    save(`${prefix}-after-contents.json`, after.contents ?? {});
    rec.dloBeforeAfter = dloBeforeAfter(contents, after.contents ?? {});
    rec.invariantsBefore = invariants(contents);
    rec.invariantsAfter = invariants(after.contents ?? {});
    rec.updatedAt = after.updatedAt;
  } else if (spec.apply && final?.result?.suggestion) {
    // No apply (failed generation): still record the proposed DLO for diagnosis.
    const proposed = { ...contents, ...final.result.suggestion };
    rec.proposedDlo = dloBeforeAfter(contents, proposed);
  }
  save(`${prefix}-analysis.json`, rec);
  return rec;
}

async function limited(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; results[i] = await fn(items[i], i); }
  }));
  return results;
}

if (require.main === module) (async () => {
  const only = process.env.LIVE_ONLY ? process.env.LIVE_ONLY.split(",") : null;
  const runSpecs = only ? SPECS.filter((s) => only.includes(s.tag)) : SPECS;
  if (!exists("clones.json")) throw new Error("Run create-clones.cjs first.");
  console.log("MATRIX", runSpecs.map((s) => s.tag).join(","));
  const summary = await limited(runSpecs, Number(process.env.LIVE_CONCURRENCY || 2), async (s) => {
    if (exists(`${s.tag}-RUN-analysis.json`)) { console.log(s.tag, "RUN skip (artifact exists)"); return JSON.parse(fs.readFileSync(path.join(OUT, `${s.tag}-RUN-analysis.json`), "utf8")); }
    const r = await generate(s);
    console.log(s.tag, r.terminal, r.apply?.ok, r.proposalId, "dlo", r.dloBeforeAfter?.length ?? 0);
    return r;
  });
  save("matrix.json", summary);
  console.log("DONE", summary.length);
})().catch((e) => { console.error("ERR", e.stack); process.exit(1); });

module.exports = { generate, getDraft, api, save, exists, dloBeforeAfter, invariants, extractGroups, SPECS };
