// Fuzz generation runner — exploratory round §48. TEST-ONLY.
// Usage: node runner.cjs <startIdx> <endIdx>   (1-based inclusive, from manifest)
// Sequential, one job at a time, 60-90s gaps (seeded), 429/5xx -> wait 120s retry once,
// 401 -> refresh instructor cookie, retry once.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const BASE = "http://localhost:5000/api/v1";
const COOKIE_FILE = "/tmp/opencode/breadth/cookies.txt";
const OUT = "/tmp/opencode/fuzz/runs-fuzz";
const PW = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright";
const { checkInvariants } = require("/tmp/opencode/fuzz/check.cjs");

const MANIFEST = process.env.MANIFEST || path.join(OUT, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
const allTitles = JSON.parse(fs.readFileSync("/tmp/opencode/fuzz/all-book-titles.json", "utf8"));
const start = Number(process.argv[2] || 1), end = Number(process.argv[3] || manifest.cases.length);
let gapSeed = manifest.seed + 777;
function gapRng() { gapSeed |= 0; gapSeed = (gapSeed + 0x6D2B79F5) | 0; let t = Math.imul(gapSeed ^ (gapSeed >>> 15), 1 | gapSeed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

function cookies() { return fs.readFileSync(COOKIE_FILE, "utf8").trim(); }
async function api(method, p, body, override) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: { cookie: override ?? cookies(), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: res.status, text, json };
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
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
    fs.writeFileSync(COOKIE_FILE, cs.map(c => `${c.name}=${c.value}`).join("; "));
    return "refreshed:" + cs.map(c => c.name).join(",");
  } finally { await browser.close(); }
}
function pickContextSections(contents, includeKeys) {
  const out = {};
  for (const [k, v] of Object.entries(contents || {})) if (!includeKeys.includes(k)) out[k] = v;
  return out;
}
const draftSig = (d) => JSON.stringify({ updatedAt: d?.updatedAt ?? null, contents: d?.contents ?? null });

async function runOne(spec) {
  const dir = path.join(OUT, `${String(spec.idx).padStart(2,"0")}-${spec.tag}`);
  fs.mkdirSync(dir, { recursive: true });
  const write = (n, o) => fs.writeFileSync(path.join(dir, n), JSON.stringify(o, null, 2));
  const transport = [];
  const pollStatuses = [];
  const startedAt = new Date().toISOString();
  write("spec.json", spec);

  try { transport.push({ at: new Date().toISOString(), event: "cookie-refresh-pre", detail: await refreshCookies() }); }
  catch (e) { transport.push({ at: new Date().toISOString(), event: "cookie-refresh-pre-FAILED", detail: e.message }); }

  let draftRes = await api("GET", `/syllabus/${spec.syllabusId}`);
  if (draftRes.status === 401) {
    transport.push({ at: new Date().toISOString(), event: "401-draft-read", action: "refresh + retry once" });
    try { await refreshCookies(); } catch (e) { transport.push({ event: "refresh-failed", detail: e.message }); }
    draftRes = await api("GET", `/syllabus/${spec.syllabusId}`);
  }
  if (draftRes.status !== 200) {
    write("terminal.json", { stage: "draft-read", http: draftRes.status, body: draftRes.text });
    write("transport.json", { startedAt, transport });
    return { idx: spec.idx, tag: spec.tag, outcome: "DRAFT_READ_FAILED", status: draftRes.status };
  }
  const draft = draftRes.json.syllabus ?? draftRes.json;
  const snapshot = (d) => ({ id: d.id, updatedAt: d.updatedAt, contents: d.contents, standardsRevision: d.standardsRevision });
  const draftBefore = snapshot(draft);
  write("draft-before.json", draftBefore);

  const payload = {
    syllabusId: spec.syllabusId,
    mode: spec.mode,
    currentContents: draft.contents ?? {},
    instruction: spec.instruction,
    withBookLookup: true,
    selectedBookIds: spec.selectedBookIds ?? [],
    exclusiveBooks: Boolean(spec.exclusiveBooks),
    isRevision: false,
    requestId: crypto.randomUUID(),
    standardsRevision: draft.standardsRevision,
    baseUpdatedAt: draft.updatedAt,
  };
  if (spec.mode === "segment") {
    payload.includeKeys = spec.includeKeys;
    payload.contextSections = pickContextSections(draft.contents, spec.includeKeys);
  }
  write("payload.json", payload);

  const t0 = Date.now();
  let submit = await api("POST", "/ai/generate-syllabus", payload);
  if (submit.status === 401) {
    transport.push({ at: new Date().toISOString(), event: "401-submit", action: "refresh + retry once" });
    try { await refreshCookies(); } catch (e) { transport.push({ event: "refresh-failed", detail: e.message }); }
    submit = await api("POST", "/ai/generate-syllabus", payload);
  }
  if (submit.status === 429 || submit.status >= 500) {
    transport.push({ at: new Date().toISOString(), event: `${submit.status}-submit`, action: "wait 120000ms then retry once", body: submit.text.slice(0,300) });
    await sleep(120000);
    const t1 = Date.now();
    submit = await api("POST", "/ai/generate-syllabus", payload);
    transport.push({ at: new Date().toISOString(), event: "submit-retry", status: submit.status, msFromFirstSubmit: t1 - t0 });
  }
  write("submit.json", { http: submit.status, body: submit.json ?? submit.text.slice(0, 2000) });

  // I6: draft must be unchanged immediately after submit
  let dAfter = null;
  try {
    const rr = await api("GET", `/syllabus/${spec.syllabusId}`);
    if (rr.status === 200) dAfter = snapshot(rr.json.syllabus ?? rr.json);
    else transport.push({ at: new Date().toISOString(), event: "post-submit-draft-read", status: rr.status });
  } catch (e) { transport.push({ at: new Date().toISOString(), event: "post-submit-draft-read-ERR", detail: e.message }); }
  if (dAfter) write("draft-after-submit.json", dAfter);

  if (submit.status !== 200 && submit.status !== 202) {
    write("terminal.json", { stage: "submit", http: submit.status, body: submit.text });
    write("transport.json", { startedAt, transport });
    const ctx = { spec, submit: { http: submit.status }, pollStatuses, terminal: { http: submit.status, status: "failed", reasonCode: null, error: submit.text.slice(0,400) }, events: [], proposal: null, result: null, draftBefore, draftAfterSubmit: dAfter, draftAtTerminal: dAfter, transport, allTitles };
    const inv = checkInvariants(ctx);
    write("invariants.json", inv);
    return { idx: spec.idx, tag: spec.tag, outcome: "SUBMIT_FAILED", status: submit.status, invariants: inv.checks };
  }
  const jobId = submit.json.jobId;
  console.log(`[${spec.idx}/${spec.tag}] job ${jobId} submitted`);

  let firstEventAt = null, last = null;
  const deadline = Date.now() + 8 * 60 * 1000;
  while (Date.now() < deadline) {
    await sleep(2000);
    let poll;
    try { poll = await api("GET", `/ai/generate-syllabus/${jobId}`); }
    catch (e) { await sleep(2000); poll = await api("GET", `/ai/generate-syllabus/${jobId}`); }
    pollStatuses.push(poll.status);
    if (poll.status === 401 || poll.status === 403) {
      transport.push({ at: new Date().toISOString(), event: `${poll.status}-poll`, action: "refresh + retry poll once" });
      try { await refreshCookies(); } catch (e) { transport.push({ event: "refresh-failed", detail: e.message }); }
      poll = await api("GET", `/ai/generate-syllabus/${jobId}`);
      pollStatuses.push(poll.status);
    }
    if (poll.status !== 200 && poll.status !== 202) {
      transport.push({ at: new Date().toISOString(), event: "poll-non200", status: poll.status, body: poll.text.slice(0,200) });
      await sleep(2000);
      continue;
    }
    last = poll.json;
    if (!firstEventAt && Array.isArray(last.events) && last.events.length) firstEventAt = Date.now();
    if (last.status === "done" || last.status === "failed") break;
  }
  const tEnd = Date.now();
  if (!last || (last.status !== "done" && last.status !== "failed")) {
    write("terminal.json", { stage: "poll-timeout", http: 202, last });
    write("events.json", last?.events ?? []);
    write("timings.json", { submitToFirstEventSec: firstEventAt ? (firstEventAt-t0)/1000 : null, submitToTerminalSec: (tEnd-t0)/1000, hang: true });
    write("transport.json", { startedAt, transport, pollStatuses });
    return { idx: spec.idx, tag: spec.tag, outcome: "POLL_TIMEOUT" };
  }

  // terminal draft snapshot
  let dTerm = null;
  try {
    const rr = await api("GET", `/syllabus/${spec.syllabusId}`);
    if (rr.status === 200) dTerm = snapshot(rr.json.syllabus ?? rr.json);
  } catch (e) { transport.push({ at: new Date().toISOString(), event: "terminal-draft-read-ERR", detail: e.message }); }
  if (dTerm) write("draft-at-terminal.json", dTerm);

  const events = last.events ?? [];
  const proposal = last.result?.proposal ?? last.proposal ?? null;
  write("events.json", events);
  write("proposal.json", proposal ?? { _none: true });
  write("result.json", last.result ?? { _none: true });
  const terminal = {
    http: 200, status: last.status, reasonCode: last.reasonCode ?? null, error: last.error ?? null,
    requiresClarification: Boolean(last.requiresClarification), clarificationPrompt: last.clarificationPrompt ?? null,
    standardsRevision: last.standardsRevision ?? null, resultKeys: last.result ? Object.keys(last.result) : null,
  };
  write("terminal.json", terminal);
  const timings = { submitToFirstEventSec: firstEventAt ? (firstEventAt-t0)/1000 : null, submitToTerminalSec: (tEnd-t0)/1000, eventCount: events.length, jobId };
  write("timings.json", timings);
  write("transport.json", { startedAt, transport, pollStatuses });
  const inv = checkInvariants({ spec, submit: { http: submit.status }, pollStatuses, terminal, events, proposal, result: last.result, draftBefore, draftAfterSubmit: dAfter, draftAtTerminal: dTerm, transport, allTitles });
  write("invariants.json", inv);
  console.log(`[${spec.idx}/${spec.tag}] ${last.status} ${((tEnd-t0)/1000).toFixed(1)}s events=${events.length} proposal=${proposal?.proposalId ?? "none"} invariants=${inv.pass ? "ALL GREEN" : "DEFECTS:" + inv.defects.length}`);
  return {
    idx: spec.idx, tag: spec.tag, outcome: last.status, seconds: (tEnd-t0)/1000, events: events.length,
    proposalId: proposal?.proposalId ?? null, reasonCode: terminal.reasonCode,
    requiresClarification: terminal.requiresClarification, invariantPass: inv.pass,
    defectInvariants: inv.defects.map(d => d.invariant), error: terminal.error,
  };
}

(async () => {
  const cases = manifest.cases.filter(c => c.idx >= start && c.idx <= end);
  const results = [];
  if (start > 1) {
    const g = 60000 + Math.floor(gapRng() * 30000);
    console.log(`initial gap ${(g/1000).toFixed(0)}s before case ${start}`);
    await sleep(g);
  }
  for (let i = 0; i < cases.length; i++) {
    if (i > 0) {
      const gap = 60000 + Math.floor(gapRng() * 30000);
      console.log(`gap ${(gap/1000).toFixed(0)}s before case ${cases[i].idx}`);
      await sleep(gap);
    }
    results.push(await runOne(cases[i]));
  }
  const label = process.env.BATCH_LABEL || `${start}-${end}`;
  const summaryPath = path.join(OUT, `batch-summary-${label}.json`);
  fs.writeFileSync(summaryPath, JSON.stringify({ seed: manifest.seed, range: [start,end], startedAt: new Date().toISOString(), results }, null, 2));
  console.log(JSON.stringify(results, null, 2));
})().catch(e => { console.error("ERR", e.stack); process.exit(1); });
