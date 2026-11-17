// runner2.cjs — breadth batch RERUN driver (tags 20-26). TEST-ONLY.
// Usage: node runner2.cjs <spec.json> [spec.json ...]
// Runs sequentially with 60-90s inter-run gaps; 429/5xx -> wait 120s, retry once;
// 401 -> refresh instructor cookie via dev login, retry once.
// Writes /tmp/opencode/breadth/runs2/<tag>/{payload,terminal,events,proposal,timings,result,transport}.json
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const BASE = "http://localhost:5000/api/v1";
const COOKIE_FILE = "/tmp/opencode/breadth/cookies.txt";
const RUNS_DIR = "/tmp/opencode/breadth/runs2";
const PW = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright";

function cookies() { return fs.readFileSync(COOKIE_FILE, "utf8").trim(); }

async function api(method, p, body, cookieOverride) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: {
      cookie: cookieOverride ?? cookies(),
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

async function refreshCookies() {
  const pw = require(PW);
  const browser = await pw.chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage();
    await page.goto("http://localhost:3000/login", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: /Instructor/i }).first().click();
    await page.waitForURL(/dashboard/, { timeout: 30000 });
    const cs = await context.cookies(["http://localhost:3000", "http://localhost:5000"]);
    fs.writeFileSync(COOKIE_FILE, cs.map((c) => `${c.name}=${c.value}`).join("; "));
    return "refreshed:" + cs.map((c) => c.name).join(",");
  } finally { await browser.close(); }
}

function pickContextSections(contents, includeKeys) {
  const out = {};
  for (const [k, v] of Object.entries(contents || {})) {
    if (!includeKeys.includes(k)) out[k] = v;
  }
  return out;
}

async function runOne(specFile) {
  const spec = JSON.parse(fs.readFileSync(specFile, "utf8"));
  const dir = path.join(RUNS_DIR, spec.tag);
  fs.mkdirSync(dir, { recursive: true });
  const write = (name, obj) => fs.writeFileSync(path.join(dir, name), JSON.stringify(obj, null, 2));
  const transport = [];
  const startedAt = new Date().toISOString();

  // 0. refresh cookie before each run (auth cookies die ~20 min)
  try { transport.push({ at: new Date().toISOString(), event: "cookie-refresh-pre", detail: await refreshCookies() }); }
  catch (e) { transport.push({ at: new Date().toISOString(), event: "cookie-refresh-pre-FAILED", detail: e.message }); }

  // 1. read draft (401 -> refresh + retry once)
  let draftRes = await api("GET", `/syllabus/${spec.syllabusId}`);
  if (draftRes.status === 401) {
    transport.push({ at: new Date().toISOString(), event: "401-draft-read", action: "refresh cookie + retry once" });
    try { await refreshCookies(); } catch (e) { transport.push({ event: "refresh-failed", detail: e.message }); }
    draftRes = await api("GET", `/syllabus/${spec.syllabusId}`);
  }
  if (draftRes.status !== 200) {
    write("terminal.json", { stage: "draft-read", http: draftRes.status, body: draftRes.text });
    write("transport.json", { startedAt, transport });
    return { tag: spec.tag, outcome: "DRAFT_READ_FAILED", status: draftRes.status };
  }
  const draft = draftRes.json.syllabus ?? draftRes.json;
  const currentContents = draft.contents ?? {};
  const standardsRevision = draft.standardsRevision;
  const baseUpdatedAt = draft.updatedAt;

  // 2. payload (frontend action shape)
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

  // 3. submit (429/5xx -> wait 120s, retry once; 401 -> refresh + retry once)
  const t0 = Date.now();
  let submit = await api("POST", "/ai/generate-syllabus", payload);
  if (submit.status === 401) {
    transport.push({ at: new Date().toISOString(), event: "401-submit", action: "refresh cookie + retry once" });
    try { await refreshCookies(); } catch (e) { transport.push({ event: "refresh-failed", detail: e.message }); }
    submit = await api("POST", "/ai/generate-syllabus", payload);
  }
  if (submit.status === 429 || submit.status >= 500) {
    transport.push({ at: new Date().toISOString(), event: `${submit.status}-submit`, action: "wait 120000ms then retry once", body: submit.text.slice(0, 300) });
    await sleep(120000);
    submit = await api("POST", "/ai/generate-syllabus", payload);
    transport.push({ at: new Date().toISOString(), event: "submit-retry", status: submit.status });
  }
  write("submit.json", { http: submit.status, body: submit.json ?? submit.text.slice(0, 2000) });
  if (submit.status !== 200 && submit.status !== 202) {
    write("terminal.json", { stage: "submit", http: submit.status, body: submit.text });
    write("transport.json", { startedAt, transport });
    return { tag: spec.tag, outcome: "SUBMIT_FAILED", status: submit.status, body: submit.text.slice(0, 300) };
  }
  const jobId = submit.json.jobId;
  console.log(`[${spec.tag}] job ${jobId} submitted`);

  // 4. poll (401/403 -> refresh + retry same poll once)
  let firstEventAt = null;
  let last = null;
  const deadline = Date.now() + 8 * 60 * 1000;
  while (Date.now() < deadline) {
    await sleep(2000);
    let poll;
    try { poll = await api("GET", `/ai/generate-syllabus/${jobId}`); }
    catch (e) { await sleep(2000); poll = await api("GET", `/ai/generate-syllabus/${jobId}`); }
    if (poll.status === 401 || poll.status === 403) {
      transport.push({ at: new Date().toISOString(), event: `${poll.status}-poll`, action: "refresh cookie + retry poll once" });
      try { await refreshCookies(); } catch (e) { transport.push({ event: "refresh-failed", detail: e.message }); }
      poll = await api("GET", `/ai/generate-syllabus/${jobId}`);
    }
    // The generate-status endpoint returns 202 while running and 200 at terminal;
    // both carry the full event/result body. Only real transport/auth errors skip.
    if (poll.status !== 200 && poll.status !== 202) {
      transport.push({ at: new Date().toISOString(), event: "poll-non200", status: poll.status, body: poll.text.slice(0, 200) });
      await sleep(2000);
      continue;
    }
    last = poll.json;
    if (!firstEventAt && Array.isArray(last.events) && last.events.length > 0) firstEventAt = Date.now();
    if (last.status === "done" || last.status === "failed") break;
  }
  const tEnd = Date.now();

  if (!last || (last.status !== "done" && last.status !== "failed")) {
    write("terminal.json", { stage: "poll-timeout", http: 202, last });
    write("events.json", last?.events ?? []);
    write("timings.json", { submitToFirstEventSec: firstEventAt ? (firstEventAt - t0) / 1000 : null, submitToTerminalSec: (tEnd - t0) / 1000, hang: true });
    write("transport.json", { startedAt, transport });
    return { tag: spec.tag, outcome: "POLL_TIMEOUT" };
  }

  const events = last.events ?? [];
  const proposal = last.result?.proposal ?? last.proposal ?? null;
  write("events.json", events);
  write("proposal.json", proposal ?? { _none: true });
  write("terminal.json", {
    http: 200,
    status: last.status,
    reasonCode: last.reasonCode ?? null,
    error: last.error ?? null,
    requiresClarification: Boolean(last.requiresClarification),
    clarificationPrompt: last.clarificationPrompt ?? null,
    standardsRevision: last.standardsRevision ?? null,
    resultKeys: last.result ? Object.keys(last.result) : null,
  });
  if (last.result) write("result.json", last.result);
  write("timings.json", {
    submitToFirstEventSec: firstEventAt ? (firstEventAt - t0) / 1000 : null,
    submitToTerminalSec: (tEnd - t0) / 1000,
    eventCount: events.length,
  });
  write("transport.json", { startedAt, transport });
  console.log(`[${spec.tag}] ${last.status} in ${((tEnd - t0) / 1000).toFixed(1)}s events=${events.length} proposal=${proposal?.proposalId ?? proposal?.id ?? "none"}`);
  return { tag: spec.tag, outcome: last.status, seconds: (tEnd - t0) / 1000, events: events.length, proposalId: proposal?.proposalId ?? proposal?.id ?? null, reasonCode: last.reasonCode ?? null, requiresClarification: Boolean(last.requiresClarification) };
}

(async () => {
  const specs = process.argv.slice(2);
  const results = [];
  for (let i = 0; i < specs.length; i++) {
    if (i > 0) {
      const gap = 60000 + Math.floor(Math.random() * 30000);
      console.log(`gap ${(gap / 1000).toFixed(0)}s before ${path.basename(specs[i])}`);
      await sleep(gap);
    }
    results.push(await runOne(specs[i]));
  }
  fs.writeFileSync("/tmp/opencode/breadth/runs2/batch-summary.json", JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
})().catch((e) => { console.error("ERR", e.stack); process.exit(1); });
