const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s1-poll-500-injection.log`;
function log(msg) { const line = `[${new Date().toISOString()}] ${msg}`; console.log(line); fs.appendFileSync(LOG, line + "\n"); }
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(s => { const i = s.indexOf("="); return { name: s.slice(0, i).trim(), value: s.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const payload = fs.readFileSync("/tmp/opencode/retest-r12/case-payload-pollinj-2.json", "utf8");
const body = JSON.parse(payload);

const submitRes = await fetch("http://127.0.0.1:5000/api/v1/ai/generate-syllabus", { method: "POST", headers: { "Content-Type": "application/json", Cookie: jar }, body: JSON.stringify(body) });
const submitted = await submitRes.json();
const jobId = submitted.jobId;
log(`submit http=${submitRes.status} jobId=${jobId} requestId=${body.requestId}`);
if (!jobId) { log("submit failed: " + JSON.stringify(submitted).slice(0,300)); process.exit(1); }

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", e => errors.push("PAGEERROR " + e.message.slice(0,200)));
page.on("console", m => { if (m.type()==="error") errors.push("CONSOLE " + m.text().slice(0,200)); });

// Route: abort exactly ONE get-session request while the job is running.
let injected = false;
let getSessionCount = 0;
await page.route("**/api/auth/get-session", async route => {
  getSessionCount += 1;
  if (!injected) { injected = true; log(`ABORTING get-session #${getSessionCount} (one-time poll/auth failure injection)`); await route.abort("failed"); }
  else await route.continue();
});

await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit", { waitUntil: "domcontentloaded" });
log("editor loaded");

// Wait until injection fired (job is ~30s, get-session polls every 2s).
const injDeadline = Date.now() + 25000;
while (!injected && Date.now() < injDeadline) await page.waitForTimeout(1000);
log(`injection fired=${injected} after ${getSessionCount} get-session requests`);
// Unroute so subsequent polls proceed normally.
await page.unroute("**/api/auth/get-session");
log("unrouted; polling resumes normally");

// Let the job finish and the composer recover.
const deadline = Date.now() + 60000;
let job = null;
while (Date.now() < deadline) {
  await page.waitForTimeout(3000);
  const jr = await fetch(`http://127.0.0.1:5000/api/v1/ai/generate-syllabus/${jobId}`, { headers: { Cookie: jar } });
  job = await jr.json();
  if (job.status === "done" || job.status === "failed") break;
}
log(`job terminal status=${job?.status} reason=${job?.reasonCode ?? "null"}`);

// Check composer/UI state for recovery: look for pending suggestion / review banner / stuck spinner.
const bodyText = await page.locator("body").innerText().catch(()=>"");
const indicators = {
  hasReviewBanner: /Review \d|Pending suggestion|Accept all|Review suggestion/i.test(bodyText),
  hasErrorToast: /Generation failed|Something went wrong|Could not|Try again/i.test(bodyText),
  hasStuckSpinner: /Generating\.\.\.|Planning\.\.\.|Working\.\.\./i.test(bodyText),
  hasClarification: /Don't include|Move to Suggested Additional References/i.test(bodyText),
};
log("UI indicators: " + JSON.stringify(indicators));
log("console/page errors: " + JSON.stringify(errors.slice(0,8)));
await page.screenshot({ path: `${OUT}/s1-poll-injection-recovered.png` });
fs.writeFileSync(`${OUT}/s1-poll-500-result.json`, JSON.stringify({ jobId, requestId: body.requestId, injected, getSessionCount, terminal: job?.status, reasonCode: job?.reasonCode ?? null, indicators, errors, events: (job?.events||[]).map(e=>e.type) }, null, 2));
await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
