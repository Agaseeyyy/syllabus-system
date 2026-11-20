// NON-MUTATING: resume an already-terminal job through the real UI so the
// GenerationStatus card renders, then screenshot. NEVER clicks Accept/Reject/
// Apply/dismiss. Usage: node live-card.mjs <JOB_ID> <INSTRUCTION> <OUT_TAG>
import { chromium } from "playwright";
import fs from "node:fs";

const [JOB, INSTRUCTION, TAG] = process.argv.slice(2);
const DRAFT = "cmwhd5bsz0000nysekudhr3ec";
const jar = fs.readFileSync("/tmp/opencode/round63/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const OUT = "/tmp/opencode/round63";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
await context.addInitScript(({ key, value }) => {
  try { window.sessionStorage.setItem(key, value); } catch { /* no-op */ }
}, { key: `sam-generation:${DRAFT}`, value: JSON.stringify({ jobId: JOB, instruction: INSTRUCTION }) });
const page = await context.newPage();
const report = { tag: TAG, job: JOB, steps: [] };
const log = (m) => { report.steps.push(m); console.log(TAG, m); };
await page.goto(`http://localhost:3000/instructors/syllabi-list/${DRAFT}?mode=edit`, { waitUntil: "domcontentloaded", timeout: 60000 });
log("URL " + page.url());
try {
  await page.getByText(/Already satisfied:/i).first().waitFor({ state: "visible", timeout: 45000 });
  log("already-satisfied message visible");
} catch (e) { log("message wait failed: " + e.message.slice(0, 140)); }
const openSam = page.getByRole("button", { name: "Open SAM" });
if (await openSam.count()) { await openSam.first().click(); log("SAM panel opened"); }
else log("Open SAM button not found");
try {
  await page.getByRole("status").filter({ hasText: "Already satisfied" }).first().waitFor({ state: "visible", timeout: 20000 });
  log("neutral status card visible");
} catch (e) { log("status card wait failed: " + e.message.slice(0, 140)); }
await page.waitForTimeout(1500);
report.dom = await page.evaluate(() => {
  const q = (sel) => [...document.querySelectorAll(sel)];
  const statusCards = q('[role="status"]').map(el => (el.textContent ?? "").trim().slice(0, 300));
  const alerts = q('[role="alert"]').map(el => (el.textContent ?? "").trim().slice(0, 200));
  const actionButtons = q("button").filter(b => /Accept field|Accept all|Reject field|Reject all|Apply/i.test(b.textContent ?? "")).map(b => b.textContent.trim()).slice(0, 12);
  return { statusCards, alerts, actionButtons, bodyTail: document.body.innerText.slice(-1400) };
});
await page.screenshot({ path: `${OUT}/${TAG}-live-card.png`, fullPage: false });
log("screenshot saved; NO accept/reject/apply/dismiss clicks performed");
fs.writeFileSync(`${OUT}/${TAG}-live-card.json`, JSON.stringify(report, null, 2));
await browser.close();
