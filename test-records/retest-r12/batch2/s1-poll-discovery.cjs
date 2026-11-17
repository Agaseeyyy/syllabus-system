(async () => {
const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");

const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s1-poll-injection.log`;
function log(msg) { const line = `[${new Date().toISOString()}] ${msg}`; console.log(line); fs.appendFileSync(LOG, line + "\n"); }

// Cookie jar -> Playwright cookies
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(s => { const i = s.indexOf("="); return { name: s.slice(0, i).trim(), value: s.slice(i + 1).trim(), url: "http://localhost:3000" }; });

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
page.on("console", m => { if (/error|poll|generat|unhandled/i.test(m.text())) log("CONSOLE " + m.type() + ": " + m.text().slice(0, 300)); });
page.on("pageerror", e => log("PAGEERROR: " + e.message.slice(0, 300)));
const reqs = [];
page.on("request", r => {
  const u = r.url();
  if (/generate-syllabus|auth\/get-session|getSession|ai\/generate|action/i.test(u)) {
    reqs.push({ method: r.method(), url: u.slice(0, 200), t: Date.now() });
  }
});

// Submit a generation via the API (so we control timing), then open the editor while running.
const submitBody = fs.readFileSync("/tmp/opencode/retest-r12/case-payload-cc-1.json", "utf8");
const body = JSON.parse(submitBody);
body.requestId = `case-pollinj-1-${Date.now()}`;
const submitRes = await fetch("http://127.0.0.1:5000/api/v1/ai/generate-syllabus", {
  method: "POST", headers: { "Content-Type": "application/json", Cookie: jar }, body: JSON.stringify(body),
});
const submitted = await submitRes.json();
const jobId = submitted.jobId;
log("submit http=" + submitRes.status + " jobId=" + jobId + " requestId=" + body.requestId);

await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(3000);
log("page loaded; body snippet: " + JSON.stringify((await page.locator("body").innerText()).slice(0, 400)));

// Watch for ~35s, logging poll-ish requests and injecting ONE abort on the first eligible request.
let injected = false;
const deadline = Date.now() + 40000;
while (Date.now() < deadline) {
  await page.waitForTimeout(2000);
  const recent = reqs.slice(-8).map(r => `${r.method} ${r.url.slice(0, 120)}`).join(" | ");
  log("network: " + (recent || "(none)"));
}

// Final job state via API
const jobRes = await fetch(`http://127.0.0.1:5000/api/v1/ai/generate-syllabus/${jobId}`, { headers: { Cookie: jar } });
const job = await jobRes.json();
log("final job status=" + job.status + " reason=" + (job.reasonCode ?? "null"));
fs.writeFileSync(`${OUT}/s1-poll-injection-discovery.json`, JSON.stringify({ jobId, requestId: body.requestId, status: job.status, reasonCode: job.reasonCode ?? null, requests: reqs }, null, 2));
await page.screenshot({ path: `${OUT}/s1-poll-injection-discovery.png` });
await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
