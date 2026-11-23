import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";

const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/topic-sdg-warning`;
const cookies = JSON.parse(readFileSync(`${OUT}/cookies.json`, "utf8"));
const CLONE = "cmws3nac900033wse4p5q2yqk";
const API = "http://localhost:5000/api/v1";

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await context.addCookies(cookies);
const page = await context.newPage();
const captured = [];
page.on("request", (req) => {
  if (req.url().includes("/ai/generate-syllabus") && req.method() === "POST") {
    captured.push({ url: req.url(), body: req.postData(), jobId: null });
  }
});
page.on("response", async (res) => {
  if (res.url().includes("/ai/generate-syllabus") && res.request().method() === "POST") {
    try {
      const body = await res.json();
      const hit = captured.find((c) => c.url === res.url());
      if (hit) { hit.status = res.status(); hit.jobId = body.jobId ?? null; }
    } catch { /* ignore non-JSON */ }
  }
});
await page.goto(`http://localhost:3001/instructors/syllabi-list/${CLONE}?mode=edit`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);
await page.getByRole("button", { name: "SAM" }).first().click();
await page.waitForTimeout(800);

const card = page.locator('section[aria-label="No topic SDGs mapped"]');
console.log("card visible:", await card.isVisible());
console.log("card text:", (await card.innerText()).replace(/\n/g, " | "));

const t0 = Date.now();
await page.getByRole("button", { name: "Map SDGs" }).click();
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/v2-running.png` });
console.log("captured requests:", captured.length);
writeFileSync(`${OUT}/v2-submit-request.json`, JSON.stringify(captured, null, 2));
const payload = captured[0] ? JSON.parse(captured[0].body) : null;
const jobId = captured[0]?.jobId ?? null;
console.log("submit status/jobId:", captured[0]?.status, jobId);
console.log("submit instruction:", payload?.instruction);
console.log("submit mode/auto/keys:", payload?.mode, payload?.auto, JSON.stringify(payload?.includeKeys));
console.log("currentContents keys:", JSON.stringify(payload?.currentContents));

if (!payload || !jobId) { console.log("NO SUBMIT/JOBID CAPTURED"); await browser.close(); process.exit(2); }

// Poll through the browser context so the same auth cookie is used.
let job = null;
const pollLog = [];
while (Date.now() - t0 < 480000) {
  const res = await context.request.get(`${API}/ai/generate-syllabus/${jobId}`);
  const text = await res.text();
  pollLog.push(`${new Date().toISOString()} ${res.status()} ${text.slice(0, 140)}`);
  if (res.status() === 200) { job = JSON.parse(text); break; }
  await new Promise((r) => setTimeout(r, 5000));
}
writeFileSync(`${OUT}/v2-poll.log`, pollLog.join("\n") + "\n");
if (job) {
  writeFileSync(`${OUT}/v2-job.json`, JSON.stringify(job, null, 2));
  const result = job.result ?? {};
  const proposal = result.proposal ?? job.proposal ?? null;
  const groups = proposal?.groups ?? [];
  const summary = {
    jobId,
    terminal: job.status,
    reasonCode: result.reasonCode ?? job.reasonCode ?? null,
    error: job.error ?? null,
    clarificationKind: job.clarificationKind ?? result.clarification?.kind ?? null,
    proposalId: proposal?.proposalId ?? proposal?.id ?? null,
    groups: groups.map((g) => ({
      targetSection: g.targetSection, operation: g.operation,
      operations: (Array.isArray(g.metadata?.operations) ? g.metadata.operations : []).map((op) => ({
        kind: op.kind, findText: op.findText ?? null, instruction: op.instruction,
        isTopicSdgTarget: op.target?.isTopicSdgTarget ?? op.isTopicSdgTarget ?? null,
      })),
      values: (Array.isArray(g.changes?.values) ? g.changes.values : []).map((v) => v.value),
    })),
    events: (job.events ?? []).map((e) => ({ type: e.type, message: String(e.message ?? "").slice(0, 200) })),
  };
  writeFileSync(`${OUT}/v2-summary.json`, JSON.stringify(summary, null, 2));
  console.log("TERMINAL SUMMARY:", JSON.stringify(summary, null, 2).slice(0, 3000));
}
await page.screenshot({ path: `${OUT}/v2-after-job.png` });
await browser.close();
