"use strict";
// §98 live verification: submit AI generation jobs against fresh disposable
// clones. No proposal is applied, no source draft touched, no settings change.
// Backend must be running this worktree's code (default :5002).
require("dotenv").config({ path: "../../backend/.env" });
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const OUT = __dirname;
const BASE_URL = process.env.LIVE_BASE || "http://localhost:5002";
const JAR = process.env.COOKIE_JAR || "/tmp/opencode/dlo-ordered-list/cookies.txt";
const APP_ROOT = path.resolve(OUT, "..", "..");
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

const CODE_RE = /CO\s?\d+/i;
const plain = (html) => String(html ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

function dloSummary(contents, coStatements = []) {
  const lp = Array.isArray(contents?.learning_plan) ? contents.learning_plan : [];
  return lp.map((row, i) => {
    const dlo = String(row?.desired_learning_outcomes ?? "");
    const text = plain(dlo);
    const statements = coStatements.filter((s) => s && text.includes(s));
    return {
      row: i + 1,
      timeFrame: plain(row?.time_frame),
      dlo,
      isOrderedList: /^\s*<ol\b/i.test(dlo) || /<ol\b/i.test(dlo),
      liCount: (dlo.match(/<li\b/gi) ?? []).length,
      hasCode: CODE_RE.test(dlo),
      coStatementsInDlo: statements,
    };
  });
}

function coStatementsFrom(contents) {
  const co = Array.isArray(contents?.course_outcomes) ? contents.course_outcomes : [];
  return co
    .map((row) => plain(typeof row === "string" ? row : (row?.course_outcome ?? row?.outcome ?? row?.statement ?? "")))
    .filter((s) => s.length > 12);
}

function extractSection(proposal, final, key) {
  const groups = proposal.groups ?? [];
  for (const g of groups) {
    if (g.targetSection === key && Array.isArray(g.changes)) return g.changes;
    if (g.changes && typeof g.changes === "object" && Array.isArray(g.changes[key])) return g.changes[key];
  }
  if (Array.isArray(final?.result?.suggestion?.[key])) return final.result.suggestion[key];
  if (Array.isArray(final?.result?.contents?.[key])) return final.result.contents[key];
  return null;
}

// L1 IT 101 full/auto; L2 IT 101 section learning_plan; L3 IT 4113 section;
// L4 IT 4113 full/auto. L5 (single-outcome) is covered by the unit test.
const RUN_DEFS = {
  L1: { clone: "A", mode: "full", instruction: "Generate the complete syllabus for this course." },
  L2: { clone: "A", mode: "segment", instruction: "Regenerate the Learning Plan." },
  L3: { clone: "C", mode: "segment", instruction: "Regenerate the Learning Plan." },
  L4: { clone: "C", mode: "full", instruction: "Generate the complete syllabus for this course." },
};
const RUNS = (process.env.LIVE_RUNS ? process.env.LIVE_RUNS.split(",") : Object.keys(RUN_DEFS))
  .map((tag) => ({ tag, ...RUN_DEFS[tag] }))
  .filter((run) => run.clone && run.mode);

(async () => {
  const summary = [];
  for (const run of RUNS) {
    if (fs.existsSync(path.join(OUT, `${run.tag}-poll.json`))) {
      console.log(run.tag, "SKIP (poll artifact already exists)");
      continue;
    }
    const meta = clones[run.clone];
    const { response, text } = await api(`/api/v1/syllabus/${meta.cloneId}`);
    if (!response.ok) throw new Error(`GET draft ${meta.cloneId}: ${response.status} ${text.slice(0, 200)}`);
    const draft = JSON.parse(text);
    const contents = JSON.parse(JSON.stringify(draft.contents ?? {}));

    const payload = {
      syllabusId: meta.cloneId,
      mode: run.mode,
      instruction: run.instruction,
      withBookLookup: false,
      exclusiveBooks: false,
      requestId: `dlo-ol-${run.tag}-${Date.now()}`,
      baseUpdatedAt: draft.updatedAt,
      standardsRevision: draft.standardsRevision,
    };
    if (run.mode === "full") payload.currentContents = contents;
    else {
      payload.includeKeys = ["learning_plan"];
      payload.currentContents = contents;
      payload.contextSections = Object.fromEntries(Object.entries(contents).filter(([k]) => k !== "learning_plan" && !k.startsWith("_")));
    }
    fs.writeFileSync(path.join(OUT, `${run.tag}-payload.json`), JSON.stringify(payload, null, 2));

    const { response: resp, text: submitText } = await api("/api/v1/ai/generate-syllabus", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const submit = JSON.parse(submitText);
    fs.writeFileSync(path.join(OUT, `${run.tag}-submit.json`), JSON.stringify({ http: resp.status, ...submit }, null, 2));
    const rec = {
      tag: run.tag, clone: run.clone, cloneId: meta.cloneId, courseCode: meta.courseCode,
      mode: run.mode, scope: run.mode === "full" ? "full" : "learning_plan",
      instruction: run.instruction, jobId: submit.jobId ?? null, submitHttp: resp.status,
    };
    if (!submit.jobId) {
      rec.terminal = "submit-failed";
      rec.error = JSON.stringify(submit).slice(0, 300);
      summary.push(rec);
      console.log(run.tag, "SUBMIT FAILED", resp.status, rec.error);
      continue;
    }

    const deadline = Date.now() + 12 * 60 * 1000;
    let final = null, polls = 0;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 5000));
      const { text: pollText } = await api(`/api/v1/ai/generate-syllabus/${submit.jobId}`);
      final = JSON.parse(pollText);
      polls++;
      if (polls % 6 === 0) console.log(run.tag, "poll", polls, final.status);
      if (["done", "failed", "cancelled", "canceled"].includes(final.status)) break;
    }
    fs.writeFileSync(path.join(OUT, `${run.tag}-poll.json`), JSON.stringify(final, null, 2));

    const proposal = final?.result?.proposal ?? final?.proposal ?? {};
    const genLp = extractSection(proposal, final, "learning_plan");
    const genCo = extractSection(proposal, final, "course_outcomes");
    const coSource = genCo?.length ? genCo : contents.course_outcomes;
    const coStatements = coStatementsFrom({ course_outcomes: coSource });
    const rows = dloSummary({ learning_plan: genLp }, coStatements);
    fs.writeFileSync(path.join(OUT, `${run.tag}-generated-dlo.json`), JSON.stringify(rows, null, 2));
    fs.writeFileSync(path.join(OUT, `${run.tag}-generated-co.json`), JSON.stringify(genCo ?? null, null, 2));

    const alignment = extractSection(proposal, final, "alignment_assessment_tasks") ?? [];
    const alignmentText = alignment.map((row) => Object.values(row ?? {}).map(plain).join(" ")).join(" ");
    rec.polls = polls;
    rec.terminal = final?.status ?? "unknown";
    rec.proposalId = proposal.proposalId ?? proposal.id ?? null;
    rec.rowCount = Array.isArray(genLp) ? genLp.length : null;
    rec.olRows = rows.filter((r) => r.isOrderedList).length;
    rec.olRowsWithLi = rows.filter((r) => r.isOrderedList && r.liCount >= 2).length;
    rec.pRows = rows.filter((r) => !r.isOrderedList && /^<p\b/i.test(r.dlo)).length;
    rec.rowsWithCode = rows.filter((r) => r.hasCode).length;
    rec.rowsWithCoStatement = rows.filter((r) => r.coStatementsInDlo.length).length;
    rec.coSectionRows = Array.isArray(coSource) ? coSource.length : null;
    rec.alignmentRows = Array.isArray(alignment) ? alignment.length : 0;
    rec.alignmentHasCoCode = CODE_RE.test(alignmentText);
    rec.alignmentHasCoStatement = coStatements.some((s) => alignmentText.includes(s));
    rec.reasonCode = final?.reasonCode ?? null;
    rec.error = String(final?.error ?? "").slice(0, 300);
    summary.push(rec);
    console.log(run.tag, "TERMINAL", rec.terminal, "prop", rec.proposalId, "rows", rec.rowCount,
      "ol", rec.olRows, "ol>=2li", rec.olRowsWithLi, "p", rec.pRows,
      "codeRows", rec.rowsWithCode, "statementRows", rec.rowsWithCoStatement,
      "coRows", rec.coSectionRows, "align", rec.alignmentRows,
      "alignCode", rec.alignmentHasCoCode, "alignStmt", rec.alignmentHasCoStatement,
      "reason", rec.reasonCode ?? "");
  }
  fs.writeFileSync(path.join(OUT, "matrix.json"), JSON.stringify(summary, null, 2));
})().catch((e) => { console.error("ERR", e.stack); process.exit(1); });
