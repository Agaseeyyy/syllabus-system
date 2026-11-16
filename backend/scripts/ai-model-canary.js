#!/usr/bin/env node
"use strict";

// M2 model-change canary (handoff section 33).
//
// Submits the canonical citation contract cases against the CURRENT ai_config
// and prints a comparison-ready summary per case: jobId, status, reasonCode,
// supported set, clarification SHA-256 and the job's "model" event. It NEVER
// applies a proposal and NEVER writes to the database — submit and poll only.
//
// Auth: pass a freshly refreshed session cookie as --cookie / CANARY_COOKIE,
// or point --cookie-file at a file containing the cookie string. The script
// does not depend on any /tmp artifact; refresh cookies however your setup
// requires, then hand the resulting string to this script.
//
// Usage:
//   node backend/scripts/ai-model-canary.js --cookie "$(cat /tmp/opencode/retest-r12/cookies.txt)"
//   CANARY_COOKIE="$(cat cookies.txt)" node backend/scripts/ai-model-canary.js
//   node backend/scripts/ai-model-canary.js --cookie-file cookies.txt --api http://localhost:5000
//   node backend/scripts/ai-model-canary.js --help
//
// Compare the printed SHA-256 against the recorded known-good
// f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb (handoff
// sections 30-32). A different tuple/SHA means interpretation drift: stop and
// investigate before instructors hit it.

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// ---- Parameterized cases (edit here to extend the canary) -----------------
const BOOKS = [
  "cmua6pvec021hfu8kj5qnmfaw",
  "cmu1j0cma018b9g8k0cl0vf4b",
  "cmu7buefd025n7q8k2gc8hutj",
];
const CASES = [
  {
    id: "add-3-en",
    instruction: "Add the selected books to Weeks 5-6 of the Learning Plan.",
    bookIds: BOOKS,
  },
  {
    id: "add-3-fil",
    instruction: "Idagdag ang mga napiling libro sa Weeks 5-6 ng Learning Plan.",
    bookIds: BOOKS,
  },
  // Opt-in remove case. Enable with --include-remove.
  {
    id: "remove-1",
    instruction: "Remove the Cisco data center fundamentals reference from Weeks 5-6 of the Learning Plan.",
    bookIds: [BOOKS[1]],
    optional: true,
  },
];

// Stable baseline fixture: currentContents + contextSections captured from the
// canonical draft. The draft's live updatedAt/revision are read from GET
// /api/v1/syllabus/:id so the request passes the staleness gate. The payload is
// reconstructed here rather than fixed wholesale so a fresh requestId (cache
// bypass) and current draft metadata are always used.
const FIXTURE_PATH = path.join(__dirname, "ai-canary-fixtures", "citation-canary-base.json");
const POLL_MS = Number(process.env.CANARY_POLL_MS) || 2500;
const JOB_TIMEOUT_MS = Number(process.env.CANARY_JOB_TIMEOUT_MS) || 15 * 60 * 1000;
const KNOWN_GOOD_SHA = "f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb";

function help() {
  process.stdout.write(`M2 model-change canary — submit + poll canonical citation cases; never applies proposals.

Usage:
  node backend/scripts/ai-model-canary.js --cookie "<cookie string>" [options]
  CANARY_COOKIE="<cookie string>" node backend/scripts/ai-model-canary.js [options]

Options:
  --cookie <string>     Session cookie header value (or set CANARY_COOKIE).
  --cookie-file <path>  File containing the cookie string (or set CANARY_COOKIE_FILE).
  --api <url>           Backend API root (default http://localhost:5000).
  --case <id>           Run only this case id (repeatable). Default: all non-optional.
  --include-remove      Also run the optional remove case.
  --output-dir <path>   Save terminal JSONs here (default: print only).
  --help                Show this help.

Summary fields per case: jobId, status, reasonCode, supported set,
clarification SHA-256, model event. Compare SHA against known-good ${KNOWN_GOOD_SHA}.
The script never logs or prints an API key.
`);
}

function parseArgs(argv) {
  const opts = { api: "http://localhost:5000", cases: [], includeRemove: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") { opts.help = true; continue; }
    if (arg === "--include-remove") { opts.includeRemove = true; continue; }
    const takes = ["--cookie", "--cookie-file", "--api", "--case", "--output-dir"];
    if (takes.includes(arg)) {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${arg} requires a value`);
      if (arg === "--cookie") opts.cookie = value;
      else if (arg === "--cookie-file") opts.cookieFile = value;
      else if (arg === "--api") opts.api = value.replace(/\/$/, "");
      else if (arg === "--case") opts.cases.push(value);
      else if (arg === "--output-dir") opts.outputDir = value;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  opts.cookie = opts.cookie || process.env.CANARY_COOKIE || "";
  opts.cookieFile = opts.cookieFile || process.env.CANARY_COOKIE_FILE || "";
  if (!opts.cookie && opts.cookieFile) opts.cookie = fs.readFileSync(opts.cookieFile, "utf8").trim();
  return opts;
}

let cookie = "";
let api = "http://localhost:5000";

async function request(endpoint, { method = "GET", body } = {}) {
  const headers = { "content-type": "application/json", origin: "http://localhost:3000" };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(api + endpoint, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(90_000),
  });
  let payload;
  try { payload = await response.json(); } catch { payload = { raw: String(await response.text()).slice(0, 500) }; }
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status} ${endpoint}: ${JSON.stringify(payload).slice(0, 600)}`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

// Wrap a single request in one retry for transport errors (network throw or
// 5xx/429). Retries are counted and reported separately, never silently.
async function withOneRetry(label, fn) {
  let retries = 0;
  for (let attempt = 0; attempt <= 1; attempt += 1) {
    try {
      const result = await fn();
      return { result, retries };
    } catch (error) {
      const transport = !(error.status) || error.status === 429 || error.status >= 500;
      if (!transport || attempt === 1) throw { error, retries };
      retries += 1;
      process.stderr.write(`[canary] transport error on ${label}, retrying once: ${error.message.slice(0, 160)}\n`);
    }
  }
  throw new Error("unreachable");
}

function supportedSet(job) {
  const clarification = job?.proposal?.clarification ?? job?.result?.proposal?.clarification ?? null;
  if (!clarification || typeof clarification !== "object") return null;
  return {
    supported: clarification.supportedBookIds ?? [],
    unsupported: clarification.bookIds ?? [],
    reason: clarification.reason ?? null,
  };
}

function clarificationSha(job) {
  const clarification = job?.proposal?.clarification ?? job?.result?.proposal?.clarification ?? null;
  return crypto.createHash("sha256").update(JSON.stringify(clarification ?? null)).digest("hex");
}

function modelEvent(job) {
  const events = Array.isArray(job?.events) ? job.events : [];
  const found = events.filter((event) => event && event.type === "model");
  return found.length ? found[found.length - 1].message : null;
}

async function pollJob(jobId) {
  const started = Date.now();
  for (;;) {
    const job = await request(`/api/v1/ai/generate-syllabus/${encodeURIComponent(jobId)}`);
    if (["done", "failed"].includes(job.status)) return job;
    if (Date.now() - started > JOB_TIMEOUT_MS) return { ...job, status: "timeout", error: "canary job timeout" };
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

async function runCase(testCase, fixture, outputDir) {
  const submission = {
    syllabusId: fixture.syllabusId,
    mode: "segment",
    includeKeys: fixture.includeKeys,
    contextSections: fixture.contextSections,
    currentContents: fixture.currentContents,
    instruction: testCase.instruction,
    withBookLookup: true,
    selectedBookIds: testCase.bookIds,
    exclusiveBooks: fixture.exclusiveBooks,
    standardsRevision: fixture.standardsRevision,
    requestId: `canary-${testCase.id}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
    baseUpdatedAt: fixture.baseUpdatedAt,
  };

  let submitted;
  let retries = 0;
  try {
    const started = await withOneRetry(`${testCase.id}/submit`, () => request("/api/v1/ai/generate-syllabus", { method: "POST", body: submission }));
    submitted = started.result;
    retries += started.retries;
    const polled = await withOneRetry(`${testCase.id}/poll`, async () => {
      const job = await pollJob(submitted.jobId);
      if (job.status === "timeout") throw Object.assign(new Error(job.error), { status: 408 });
      return job;
    });
    submitted = polled.result;
    retries += polled.retries;
  } catch (caught) {
    retries += caught.retries ?? 0;
    throw Object.assign(new Error(`case ${testCase.id} failed: ${caught.error?.message ?? caught.message}`), { retries });
  }

  const summary = {
    case: testCase.id,
    jobId: submitted.id ?? submitted.jobId,
    status: submitted.status,
    reasonCode: submitted.reasonCode ?? null,
    supportedSet: supportedSet(submitted),
    clarificationSha256: clarificationSha(submitted),
    modelEvent: modelEvent(submitted),
    retries,
    matchesKnownGood: clarificationSha(submitted) === KNOWN_GOOD_SHA,
  };
  if (outputDir) {
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(path.join(outputDir, `m2-canary-${testCase.id}-${summary.jobId}.json`), JSON.stringify(submitted, null, 2));
  }
  return summary;
}

(async () => {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); }
  catch (error) { process.stderr.write(`${error.message}\n\n`); help(); process.exitCode = 2; return; }
  if (opts.help) { help(); return; }
  if (!opts.cookie) {
    process.stderr.write("Missing cookie. Pass --cookie, --cookie-file, or CANARY_COOKIE. Run with --help for usage.\n");
    process.exitCode = 2;
    return;
  }
  cookie = opts.cookie;
  api = opts.api;

  const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf8"));
  // Refresh metadata from the live draft (read-only GET) so the staleness
  // gate passes without hard-coding an updatedAt/revision that may move.
  const draft = await request(`/api/v1/syllabus/${encodeURIComponent(fixture.syllabusId)}`);
  fixture.baseUpdatedAt = draft.updatedAt;
  fixture.standardsRevision = draft.standardsRevision ?? draft.standardsSnapshot?.revision ?? fixture.standardsRevision;

  let selected = CASES.filter((item) => !item.optional || opts.includeRemove);
  if (opts.cases.length) selected = selected.filter((item) => opts.cases.includes(item.id));
  if (!selected.length) {
    process.stderr.write(`No cases selected. Available: ${CASES.map((item) => item.id).join(", ")}\n`);
    process.exitCode = 2;
    return;
  }

  const summaries = [];
  for (const testCase of selected) {
    process.stdout.write(`[canary] running ${testCase.id} ...\n`);
    const summary = await runCase(testCase, fixture, opts.outputDir);
    summaries.push(summary);
  }

  process.stdout.write("\n=== M2 model-change canary summary ===\n");
  for (const summary of summaries) {
    process.stdout.write([
      `case              ${summary.case}`,
      `jobId             ${summary.jobId}`,
      `status            ${summary.status}`,
      `reasonCode        ${summary.reasonCode}`,
      `supported set     ${JSON.stringify(summary.supportedSet)}`,
      `clarification SHA ${summary.clarificationSha256}`,
      `model event       ${summary.modelEvent}`,
      `transport retries ${summary.retries}`,
      `matches known-good ${summary.matchesKnownGood}`,
      "",
    ].join("\n"));
  }
})().catch((error) => {
  process.stderr.write(`[canary] fatal: ${error?.message ?? String(error)}\n`);
  process.exitCode = 1;
});
