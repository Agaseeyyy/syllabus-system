"use strict";
// LIVE CITATION PROGRESS — two §108 fill runs against the candidate server on
// :5001. Polls the existing job endpoint every ~1s and records every DISTINCT
// progress state with a timestamp. No proposal is applied; clones only.
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const API = process.env.API || "http://localhost:5001/api/v1";
const LOG = "/tmp/opencode/backend-citation-progress.log";
const JAR = "/tmp/opencode/qa-cookie.txt";
const cookie = () => fs.readFileSync(JAR, "utf8").split(/\r?\n/)
  .map(line => line.replace(/^#HttpOnly_/, ""))
  .filter(line => line.trim() && !line.startsWith("#"))
  .map(line => line.split("\t"))
  .filter(fields => fields.length >= 7 && fields[5] === "better-auth.session_token")
  .map(fields => `${fields[5]}=${fields[6]}`).join("; ");
const INSTRUCTION = "Fill every empty cell in Course Outcomes, Learning Plan, IX. COURSE ASSESSMENT MEASURES and 1 other section without changing existing content.";
const INCLUDE_KEYS = ["course_assessment_measures", "continuous_quality_improvement_measures", "course_outcomes", "learning_plan"];
const RUNS = [
  { tag: "L1", clone: "citation_progress_L1" },
  { tag: "L2", clone: "citation_progress_L2" },
].filter(run => !process.env.ONLY || process.env.ONLY.split(",").includes(run.tag));
const SUFFIX = process.env.SUFFIX ? `-${process.env.SUFFIX}` : "";

async function api(pathname, options = {}) {
  const headers = { ...(options.headers ?? {}), Cookie: cookie(),
    ...(options.body ? { "Content-Type": "application/json" } : {}) };
  let res = await fetch(`${API}${pathname}`, { ...options, headers });
  let text = await res.text();
  if (res.status === 401) throw new Error(`auth expired (401) at ${pathname}`);
  let body = null;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { res, body, text };
}

const clean = value => String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const weekRows = contents => (Array.isArray(contents?.learning_plan) ? contents.learning_plan : [])
  .map(row => ({ week: clean(row.time_frame ?? row.week_range ?? row.week ?? row.timeFrame), refsLen: String(row.references ?? "").length }));

(async () => {
  const summary = [];
  for (const run of RUNS) {
    const logStart = fs.existsSync(LOG) ? fs.statSync(LOG).size : 0;
    const { res: draftRes, body: draft } = await api(`/syllabus/${run.clone}`);
    if (draftRes.status !== 200) throw new Error(`${run.tag} draft ${draftRes.status}: ${JSON.stringify(draft).slice(0, 200)}`);
    const contents = draft.contents ?? draft;
    fs.writeFileSync(path.join(ROOT, `${run.tag}${SUFFIX}-before-rows.json`), JSON.stringify(weekRows(contents), null, 2));
    const payload = {
      syllabusId: run.clone, mode: "segment", auto: false, includeKeys: INCLUDE_KEYS,
      currentContents: contents, instruction: INSTRUCTION, withBookLookup: true, exclusiveBooks: false,
      requestId: `citation-progress-${run.tag}${SUFFIX}-${Date.now()}`, baseUpdatedAt: draft.updatedAt,
      standardsRevision: draft.standardsRevision || undefined,
    };
    fs.writeFileSync(path.join(ROOT, `${run.tag}${SUFFIX}-payload.json`), JSON.stringify(payload, null, 2));

    const t0 = Date.now();
    const submit = await api("/ai/generate-syllabus", { method: "POST", body: JSON.stringify(payload) });
    fs.writeFileSync(path.join(ROOT, `${run.tag}${SUFFIX}-submit.json`), JSON.stringify({ status: submit.res.status, body: submit.body }, null, 2));
    console.log(run.tag, "submit", submit.res.status, JSON.stringify(submit.body).slice(0, 200));
    if (submit.res.status !== 202) throw new Error(`${run.tag} submit failed`);
    const jobId = submit.body.jobId;

    const distinct = [];
    let lastKey = null;
    let polls = 0;
    let job = null;
    while (Date.now() - t0 < 540000) {
      const poll = await api(`/ai/generate-syllabus/${jobId}`);
      polls++;
      if (poll.res.status === 200 || poll.res.status === 202) {
        job = poll.body;
        const key = JSON.stringify(job.progress ?? null);
        if (key !== lastKey) {
          lastKey = key;
          distinct.push({ at: new Date().toISOString(), dtMs: Date.now() - t0, state: job.progress ?? null });
        }
        if (["done", "failed", "cancelled", "canceled"].includes(job.status)) break;
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    const wallMs = Date.now() - t0;
    fs.writeFileSync(path.join(ROOT, `${run.tag}${SUFFIX}-progress.json`), JSON.stringify({ jobId, polls, distinct }, null, 2));
    if (!job) throw new Error(`${run.tag} no terminal job`);
    fs.writeFileSync(path.join(ROOT, `${run.tag}${SUFFIX}-job.json`), JSON.stringify(job, null, 2));
    if (fs.existsSync(LOG)) {
      const fd = fs.openSync(LOG, "r");
      const buf = Buffer.alloc(fs.statSync(LOG).size - logStart);
      fs.readSync(fd, buf, 0, buf.length, logStart);
      fs.closeSync(fd);
      fs.writeFileSync(path.join(ROOT, `${run.tag}${SUFFIX}-backend.log`), buf.toString("utf8"));
    }
    const proposal = job.result?.proposal ?? job.proposal ?? null;
    fs.writeFileSync(path.join(ROOT, `${run.tag}${SUFFIX}-proposal.json`), JSON.stringify(proposal, null, 2));
    const events = (job.events ?? []).map(e => ({ at: e.at, type: e.type, message: String(e.message ?? "") }));
    fs.writeFileSync(path.join(ROOT, `${run.tag}${SUFFIX}-events.json`), JSON.stringify(events, null, 2));
    const lpGroup = (proposal?.groups ?? []).find(g => g.targetSection === "learning_plan") ?? null;
    const mappings = lpGroup?.metadata?.referenceMapping ?? [];
    const coverage = {
      weekRows: weekRows(contents).length,
      mappingCount: mappings.length,
      complete: mappings.filter(m => m.status === "complete").length,
      partial: mappings.filter(m => m.status === "partial").length,
      unavailable: mappings.filter(m => m.status === "unavailable").length,
      unsupported: mappings.filter(m => m.status === "unsupported").length,
      assumptionEntries: mappings.flatMap(m => m.evidence ?? []).filter(e => e.assumed || e.assumedReason).length,
    };
    const phases = Object.fromEntries((job.phases ?? []).map(p => [p.name ?? p.phase, p.ms]));
    const summaryRow = {
      tag: run.tag, clone: run.clone, jobId, status: job.status, wallMs, polls,
      distinctProgressStates: distinct.length,
      distinctCurrents: [...new Set(distinct.map(d => d.state?.current ?? null))],
      phases, coverage,
      judgeCalls: events.filter(e => /assessment calls|judge/i.test(e.message)).slice(-3),
      weekGap: job.weekGapDiagnostics ?? null,
      failed: job.status === "failed" ? { reasonCode: job.reasonCode ?? job.result?.reasonCode, error: job.error } : null,
    };
    summary.push(summaryRow);
    fs.writeFileSync(path.join(ROOT, `${run.tag}${SUFFIX}-summary.json`), JSON.stringify(summaryRow, null, 2));
    console.log(run.tag, "done", summaryRow.status, `${wallMs}ms`, `${distinct.length} distinct progress states`, JSON.stringify(summaryRow.distinctCurrents));
  }
  fs.writeFileSync(path.join(ROOT, `live-summary${SUFFIX}.json`), JSON.stringify(summary, null, 2));
})().catch(error => { console.error("LIVE RUN FAILED", error.stack); process.exit(1); });
