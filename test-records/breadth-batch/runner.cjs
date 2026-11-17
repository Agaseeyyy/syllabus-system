// runner.cjs — breadth batch 3 driver. TEST-ONLY.
// Usage: node runner.cjs <specFile.json>
// Spec: { tag, syllabusId, mode, instruction, selectedBookIds, exclusiveBooks,
//         includeKeys, isRevision, revisionSourceId }
// Writes /tmp/opencode/breadth/runs/<tag>/{payload,terminal,events,proposal,timings}.json
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const BASE = "http://localhost:5000/api/v1";
const COOKIE_FILE = "/tmp/opencode/breadth/cookies.txt";
const RUNS_DIR = "/tmp/opencode/breadth/runs";

function cookies() {
  return fs.readFileSync(COOKIE_FILE, "utf8").trim();
}

async function api(method, p, body) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: {
      cookie: cookies(),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: res.status, text, json };
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function pickContextSections(contents, includeKeys) {
  const out = {};
  for (const [k, v] of Object.entries(contents || {})) {
    if (!includeKeys.includes(k)) out[k] = v;
  }
  return out;
}

(async () => {
  const spec = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const dir = path.join(RUNS_DIR, spec.tag);
  fs.mkdirSync(dir, { recursive: true });
  const write = (name, obj) => fs.writeFileSync(path.join(dir, name), JSON.stringify(obj, null, 2));

  // 1. read draft immediately before POST
  const draftRes = await api("GET", `/syllabus/${spec.syllabusId}`);
  if (draftRes.status !== 200) {
    write("terminal.json", { stage: "draft-read", http: draftRes.status, body: draftRes.text });
    console.error("DRAFT READ FAILED", draftRes.status, draftRes.text.slice(0, 300));
    process.exit(2);
  }
  const draft = draftRes.json.syllabus ?? draftRes.json;
  const currentContents = draft.contents ?? {};
  const standardsRevision = draft.standardsRevision;
  const baseUpdatedAt = draft.updatedAt;

  // 2. build payload matching the frontend action shape
  const payload = {
    syllabusId: spec.syllabusId,
    mode: spec.mode,
    currentContents,
    instruction: spec.instruction,
    withBookLookup: true,
    selectedBookIds: spec.selectedBookIds ?? [],
    exclusiveBooks: Boolean(spec.exclusiveBooks),
    isRevision: Boolean(spec.isRevision),
    requestId: crypto.randomUUID(),
    standardsRevision,
    baseUpdatedAt,
  };
  if (spec.mode === "segment") {
    payload.includeKeys = spec.includeKeys;
    payload.contextSections = pickContextSections(currentContents, spec.includeKeys);
  }
  if (spec.isRevision) payload.revisionSourceId = spec.revisionSourceId ?? spec.syllabusId;
  write("payload.json", payload);

  const t0 = Date.now();
  let submit = await api("POST", "/ai/generate-syllabus", payload);
  if (submit.status === 429 || submit.status >= 500) {
    console.log(`submit ${submit.status} -> retry in 120s`);
    await sleep(120000);
    submit = await api("POST", "/ai/generate-syllabus", payload);
  }
  if (submit.status !== 200 && submit.status !== 202) {
    write("terminal.json", { stage: "submit", http: submit.status, body: submit.text });
    console.error("SUBMIT FAILED", submit.status, submit.text.slice(0, 500));
    process.exit(3);
  }
  const jobId = submit.json.jobId;
  console.log(`[${spec.tag}] job ${jobId} submitted`);

  // 3. poll
  let firstEventAt = null;
  let last = null;
  const deadline = Date.now() + 8 * 60 * 1000;
  while (Date.now() < deadline) {
    await sleep(2000);
    let poll;
    try {
      poll = await api("GET", `/ai/generate-syllabus/${jobId}`);
    } catch (e) {
      await sleep(2000);
      poll = await api("GET", `/ai/generate-syllabus/${jobId}`);
    }
    if (poll.status === 401 || poll.status === 403) {
      write("terminal.json", { stage: "poll-auth", http: poll.status, body: poll.text });
      console.error("AUTH EXPIRED during poll");
      process.exit(4);
    }
    last = poll.json;
    if (!firstEventAt && Array.isArray(last.events) && last.events.length > 0) {
      firstEventAt = Date.now();
    }
    if (last.status === "done" || last.status === "failed") break;
  }
  const tEnd = Date.now();

  if (!last || (last.status !== "done" && last.status !== "failed")) {
    write("terminal.json", { stage: "poll-timeout", http: 202, last });
    write("events.json", last?.events ?? []);
    write("timings.json", { submitToFirstEventSec: firstEventAt ? (firstEventAt - t0) / 1000 : null, submitToTerminalSec: (tEnd - t0) / 1000, hang: true });
    console.error("HANG/TIMEOUT");
    process.exit(5);
  }

  const events = last.events ?? [];
  const proposal = last.result?.proposal ?? last.proposal ?? null;
  write("events.json", events);
  write("proposal.json", proposal ?? { _none: true });
  write("terminal.json", {
    http: last.status === "done" ? 200 : 200,
    status: last.status,
    reasonCode: last.reasonCode ?? null,
    error: last.error ?? null,
    requiresClarification: Boolean(last.requiresClarification),
    clarificationPrompt: last.clarificationPrompt ?? null,
    standardsRevision: last.standardsRevision ?? null,
    resultKeys: last.result ? Object.keys(last.result) : null,
  });
  // full result for quality review
  if (last.result) write("result.json", last.result);
  write("timings.json", {
    submitToFirstEventSec: firstEventAt ? (firstEventAt - t0) / 1000 : null,
    submitToTerminalSec: (tEnd - t0) / 1000,
    eventCount: events.length,
  });
  console.log(`[${spec.tag}] ${last.status} in ${((tEnd - t0) / 1000).toFixed(1)}s events=${events.length} proposal=${proposal?.proposalId ?? proposal?.id ?? "none"}`);
})().catch((e) => { console.error("ERR", e.stack); process.exit(1); });
