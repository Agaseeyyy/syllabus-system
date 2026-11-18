// A3 — malformed payload battery (§48). TEST-ONLY. No applies, no code changes.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const BASE = "http://localhost:5000/api/v1";
const COOKIE_FILE = "/tmp/opencode/breadth/cookies.txt";
const OUT = "/tmp/opencode/fuzz/runs-fuzz/A3-malformed";
const PW = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright";
fs.mkdirSync(OUT, { recursive: true });
const SID = "cmweqs6rl0002u9senxnps20m";
function cookies() { return fs.readFileSync(COOKIE_FILE, "utf8").trim(); }
async function api(method, p, body) {
  const res = await fetch(`${BASE}${p}`, { method, headers: { cookie: cookies(), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, text, json };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function refresh() {
  const pw = require(PW); const b = await pw.chromium.launch({ headless: true });
  try {
    const c = await b.newContext({ viewport: { width: 1600, height: 1000 } }); const p = await c.newPage();
    await p.goto("http://localhost:3000/login", { waitUntil: "domcontentloaded" }); await p.waitForTimeout(1500);
    await p.getByRole("button", { name: /Instructor/i }).first().click(); await p.waitForURL(/dashboard/, { timeout: 30000 });
    const cs = await c.cookies(["http://localhost:3000", "http://localhost:5000"]);
    fs.writeFileSync(COOKIE_FILE, cs.map(x => `${x.name}=${x.value}`).join("; "));
  } finally { await b.close(); }
}
const sig = d => JSON.stringify({ updatedAt: d?.updatedAt ?? null, contents: d?.contents ?? null });

(async () => {
  await refresh();
  const dr = await api("GET", `/syllabus/${SID}`);
  if (dr.status !== 200) throw new Error("draft read " + dr.status + " " + dr.text.slice(0,200));
  const draft = dr.json.syllabus ?? dr.json;
  const contents = draft.contents ?? {};
  const base = () => ({
    syllabusId: SID, mode: "segment", includeKeys: ["learning_plan"],
    contextSections: Object.fromEntries(Object.entries(contents).filter(([k]) => k !== "learning_plan")),
    currentContents: contents, instruction: "Add one reading to Week 5.", withBookLookup: true,
    selectedBookIds: [], exclusiveBooks: false, isRevision: false, requestId: crypto.randomUUID(),
    standardsRevision: draft.standardsRevision, baseUpdatedAt: draft.updatedAt,
  });
  const cases = [
    { name: "missing-instruction", make: () => { const p = base(); delete p.instruction; return p; } },
    { name: "unknown-section-key", make: () => { const p = base(); p.includeKeys = ["definitely_not_a_template_key"]; p.contextSections = { ...p.contextSections, definitely_not_a_template_key: {} }; return p; } },
    { name: "bad-baseUpdatedAt", make: () => { const p = base(); p.baseUpdatedAt = "1999-01-01T00:00:00.000Z"; return p; } },
    { name: "overlong-instruction", make: () => { const p = base(); p.instruction = ("Add verified references from the catalog to Week 5. " ).repeat(2000); return p; } },
  ];
  const results = [];
  for (const c of cases) {
    const dir = path.join(OUT, c.name); fs.mkdirSync(dir, { recursive: true });
    const payload = c.make();
    fs.writeFileSync(path.join(dir, "payload-meta.json"), JSON.stringify({
      name: c.name, instructionLength: payload.instruction?.length ?? null,
      includeKeys: payload.includeKeys, baseUpdatedAt: payload.baseUpdatedAt,
      submittedAt: new Date().toISOString(),
    }, null, 2));
    // do NOT dump a 70k-char instruction payload in full; store a trimmed copy
    fs.writeFileSync(path.join(dir, "payload-trimmed.json"), JSON.stringify({ ...payload, instruction: payload.instruction ? payload.instruction.slice(0,300) + `...[${payload.instruction.length} chars total]` : undefined }, null, 2));
    const t0 = Date.now();
    let submit = await api("POST", "/ai/generate-syllabus", payload);
    if (submit.status === 401) { await refresh(); submit = await api("POST", "/ai/generate-syllabus", payload); }
    const ms = Date.now() - t0;
    const rec = { name: c.name, status: submit.status, ms, body: submit.json ?? submit.text.slice(0,1200), instructionLength: payload.instruction?.length ?? null };
    if (submit.status === 200 || submit.status === 202) {
      const jobId = submit.json?.jobId;
      rec.jobId = jobId;
      const events = []; let last = null;
      const deadline = Date.now() + 8 * 60 * 1000;
      while (Date.now() < deadline) {
        await sleep(2000);
        const poll = await api("GET", `/ai/generate-syllabus/${jobId}`);
        if (poll.status !== 200 && poll.status !== 202) { rec.pollNon200 = poll.status; continue; }
        last = poll.json;
        if (Array.isArray(last.events)) events.push(...last.events.slice(events.length));
        if (last.status === "done" || last.status === "failed") break;
      }
      rec.terminal = last && { status: last.status, reasonCode: last.reasonCode ?? null, error: last.error ?? null, requiresClarification: Boolean(last.requiresClarification) };
      fs.writeFileSync(path.join(dir, "events.json"), JSON.stringify(events, null, 2));
    }
    const dr2 = await api("GET", `/syllabus/${SID}`);
    const d2 = dr2.status === 200 ? (dr2.json.syllabus ?? dr2.json) : null;
    rec.draftUnchanged = d2 ? sig(d2) === sig(draft) : null;
    fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify(rec, null, 2));
    console.log(`${c.name}: HTTP ${submit.status} in ${ms}ms body=${(submit.text||"").slice(0,220).replace(/\n/g," ")} terminal=${rec.terminal?.status ?? "n/a"} draftUnchanged=${rec.draftUnchanged}`);
    results.push(rec);
    await sleep(3000);
  }
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(results, null, 2));
})().catch(e => { console.error("ERR", e.stack); process.exit(1); });
