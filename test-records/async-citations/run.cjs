"use strict";
// §145 live harness — clones only; no off-limits draft is opened or written.
// Usage:
//   BASE=http://127.0.0.1:5001 COOKIE_JAR=/tmp/opencode/qa-cookie.txt \
//   MODE=both|edit|off node run.cjs LABEL CLONE
// Credentials are read from a local cookie jar only, never stored in artifacts.
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const BASE = process.env.BASE || "http://127.0.0.1:5001";
const API = `${BASE}/api/v1`;
const MODE = process.env.MODE || "both";
const LOG = process.env.BACKEND_LOG || `/tmp/opencode/async145-${process.argv[2] || "run"}.log`;
let COOKIE = process.env.COOKIE_HEADER || "";
if (!COOKIE && process.env.COOKIE_JAR) {
  COOKIE = fs.readFileSync(process.env.COOKIE_JAR, "utf8").split(/\r?\n/)
    .filter(line => line && (!line.startsWith("#") || line.startsWith("#HttpOnly_")))
    .map(line => line.replace(/^#HttpOnly_/, "").split("\t"))
    .filter(parts => parts[5] === "better-auth.session_token")
    .map(parts => `${parts[5]}=${parts[6]}`).join("; ");
}
if (!COOKIE) throw new Error("COOKIE_JAR or COOKIE_HEADER required (not stored in artifacts)");

const [label, clone] = process.argv.slice(2);
if (!label || !clone) throw new Error("usage: node run.cjs LABEL CLONE");
const INSTRUCTION = "Fill every empty cell in Course Outcomes, Learning Plan, IX. COURSE ASSESSMENT MEASURES and 1 other section without changing existing content.";
const INCLUDE_KEYS = ["course_assessment_measures", "continuous_quality_improvement_measures", "course_outcomes", "learning_plan"];

const clean = v => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const lpRows = contents => {
  const lp = Array.isArray(contents) ? contents : contents?.learning_plan;
  if (!Array.isArray(lp)) return [];
  return lp.map((r, i) => ({ i,
    week: clean(r.time_frame ?? r.week_range ?? r.week ?? r.timeFrame),
    care: /care\s*week/i.test(String(r.content_area ?? "")),
    refsLen: String(r.references ?? "").length }));
};
async function fetchJson(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { ...(opts.headers ?? {}), ...(opts.body ? { "Content-Type": "application/json" } : {}) } });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { res, body, text };
}
const write = (name, value) => fs.writeFileSync(path.join(ROOT, `${label}-${name}.json`), JSON.stringify(value, null, 2) + "\n");

(async () => {
  const logStart = fs.existsSync(LOG) ? fs.statSync(LOG).size : 0;
  let { res: draftRes, body: draft } = await fetchJson(`${API}/syllabus/${clone}`, { headers: { Cookie: COOKIE } });
  if (draftRes.status !== 200) throw new Error(`draft fetch ${draftRes.status}: ${JSON.stringify(draft).slice(0, 200)}`);
  const contents = draft.contents ?? draft;
  write("before-rows", lpRows(contents));

  const payload = { syllabusId: clone, mode: "segment", auto: false, includeKeys: INCLUDE_KEYS,
    currentContents: contents, instruction: INSTRUCTION, withBookLookup: true, exclusiveBooks: false,
    requestId: `c145-${label}-${Date.now()}`, baseUpdatedAt: draft.updatedAt, standardsRevision: draft.standardsRevision || undefined };
  write("payload", payload);

  const t0 = Date.now();
  let submit = await fetchJson(`${API}/ai/generate-syllabus`, { method: "POST", headers: { Cookie: COOKIE }, body: JSON.stringify(payload) });
  write("submit", { status: submit.res.status, body: submit.body });
  if (submit.res.status !== 202) throw new Error(`submit ${submit.res.status}: ${JSON.stringify(submit.body).slice(0, 300)}`);
  const jobId = submit.body.jobId;
  let contentJob = null;
  let referencesJob = null;
  let contentAtMs = null;
  let referencesAtMs = null;
  let failureAtMs = null;
  const pollLog = [];
  while (Date.now() - t0 < 540000) {
    const poll = await fetchJson(`${API}/ai/generate-syllabus/${jobId}`, { headers: { Cookie: COOKIE } });
    pollLog.push(`${new Date().toISOString()} ${poll.res.status} ${poll.text.slice(0, 200)}`);
    if (poll.res.status === 200) {
      if (!contentJob && poll.body.result?.proposal) {
        contentJob = poll.body;
        contentAtMs = Date.now() - t0;
      }
      if (contentJob) {
        if (poll.body.referencesProposal) { referencesJob = poll.body; referencesAtMs = Date.now() - t0; break; }
        if (poll.body.citationsError || (poll.body.events ?? []).some(e => e.type === "citations_deferred_failed")) {
          referencesJob = poll.body; failureAtMs = Date.now() - t0; break;
        }
      }
      // Flag-off: no deferred phase exists, so stop on the first done job.
      if (MODE === "off" || !(poll.body.citationsPending || contentJob)) break;
    }
    if (poll.res.status >= 400 && poll.res.status !== 425) { referencesJob = poll.body; break; }
    await new Promise(r => setTimeout(r, 2000));
  }
  fs.writeFileSync(path.join(ROOT, `${label}-poll.log`), pollLog.join("\n") + "\n");
  if (!contentJob) throw new Error("no content proposal reached done");

  if (fs.existsSync(LOG)) {
    const fd = fs.openSync(LOG, "r");
    const buf = Buffer.alloc(Math.max(0, fs.statSync(LOG).size - logStart));
    fs.readSync(fd, buf, 0, buf.length, logStart);
    fs.closeSync(fd);
    fs.writeFileSync(path.join(ROOT, `${label}-backend.log`), buf.toString("utf8"));
  }
  const contentProposal = contentJob.result?.proposal ?? null;
  const referencesProposal = referencesJob?.referencesProposal ?? null;
  write("content-job", contentJob);
  write("content-proposal", contentProposal);
  write("references-job", { status: referencesJob?.status, citationsPending: referencesJob?.citationsPending,
    citationsError: referencesJob?.citationsError, phases: referencesJob?.phases, events: referencesJob?.events });
  write("references-proposal", referencesProposal);
  write("events", (referencesJob?.events ?? contentJob.events ?? []).map(e => ({ at: e.at, type: e.type, message: String(e.message ?? "") })));

  const apply = async (proposal, extra = {}) => {
    if (!proposal) return null;
    const body = { groupIds: (proposal.groups ?? []).map(g => g.id), ...extra };
    const before = Date.now();
    const res = await fetchJson(`${API}/syllabus/${clone}/ai-updates/${proposal.proposalId}/apply`, {
      method: "POST", headers: { Cookie: COOKIE }, body: JSON.stringify(body),
    });
    return { status: res.res.status, body: res.body, ms: Date.now() - before, request: body };
  };

  const result = {
    label, base: BASE, mode: MODE, clone, jobId, instruction: INSTRUCTION, includeKeys: INCLUDE_KEYS,
    contentProposalId: contentProposal?.proposalId ?? null,
    referencesProposalId: referencesProposal?.proposalId ?? null,
    timeToContentMs: contentAtMs, timeToReferencesMs: referencesAtMs, failureAtMs,
    jobStatus: contentJob.status, phases: referencesJob?.phases ?? contentJob.phases ?? [],
    contentGroups: (contentProposal?.groups ?? []).map(g => ({ id: g.id, target: g.targetSection,
      operation: g.operation, mappingCount: (g.metadata?.referenceMapping ?? []).length })),
    referenceGroups: (referencesProposal?.groups ?? []).map(g => ({ id: g.id, target: g.targetSection,
      operation: g.operation, cells: g.authorization?.cells, patchKeys: Object.keys(g.changes ?? {}) })),
  };

  result.contentApply = await apply(contentProposal);
  write("content-apply", result.contentApply);

  if (MODE === "edit" && referencesProposal) {
    // Edit a non-CARE topic on the saved draft between the two applies.
    const fresh = await fetchJson(`${API}/syllabus/${clone}`, { headers: { Cookie: COOKIE } });
    const saved = fresh.body.contents ?? fresh.body;
    const edited = structuredClone(saved.learning_plan ?? []);
    const index = edited.findIndex(row => !/care\s*week/i.test(String(row.content_area ?? "")) && row.references);
    const target = index >= 0 ? index : edited.findIndex(row => !/care\s*week/i.test(String(row.content_area ?? "")));
    if (target >= 0) {
      edited[target].topic = "<p>Instructor rewrote this week between applies.</p>";
      const patch = await fetchJson(`${API}/syllabus/${clone}`, { method: "PATCH", headers: { Cookie: COOKIE },
        body: JSON.stringify({ fieldKey: "learning_plan", value: edited, standardsRevision: draft.standardsRevision }) });
      result.editPatch = { status: patch.res.status, body: patch.body, rowIndex: target };
    }
    write("edit-patch", result.editPatch ?? null);
  }

  result.referencesApply = await apply(referencesProposal);
  write("references-apply", result.referencesApply);

  const mapping = (referencesProposal?.groups ?? []).flatMap(g => g.metadata?.referenceMapping ?? []);
  result.coverage = {
    nonCaretMapped: mapping.filter(m => {
      const row = (referencesProposal?.groups ?? []).find(g => g.targetSection === "learning_plan")?.changes?.[String(m.rowIndex)];
      return Boolean(row);
    }).length,
    cited: mapping.filter(m => (m.sources ?? []).length > 0).length,
    complete: mapping.filter(m => m.status === "complete").length,
    careRowsTouched: (referencesProposal?.groups ?? []).flatMap(g => g.authorization?.cells ?? [])
      .filter(cell => Number(cell.split(":")[0]) === 5 || Number(cell.split(":")[0]) === 11).length,
    gaps: [...new Set(mapping.flatMap(m => (m.gaps ?? []).map(g => g.reason ?? g.status).filter(Boolean)))],
  };
  write("summary", result);
  console.log(JSON.stringify(result, null, 2));
})().catch(e => { console.error(e.stack); process.exit(1); });
