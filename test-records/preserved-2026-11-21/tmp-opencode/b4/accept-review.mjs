// B4 Phase 3: accept the ops proposal in the review UI and capture the apply response.
// Usage: node accept-review.mjs <TAG> <draftId> <sectionRegex>
import { chromium } from "playwright";
import fs from "node:fs";
const [TAG, DRAFT, SECTION] = process.argv.slice(2);
const jar = fs.readFileSync("/tmp/opencode/b4/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const OUT = "/tmp/opencode/b4";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
const applyCalls = [];
const errors = [];
page.on("response", async (res) => {
  if (/\/ai-updates\/.*\/apply/.test(res.url())) {
    let body = "";
    try { body = (await res.text()).slice(0, 1200); } catch {}
    applyCalls.push({ url: res.url(), status: res.status(), body });
  }
});
page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
const report = { tag: TAG, draft: DRAFT, steps: [] };
const log = m => { report.steps.push(m); console.log(TAG, m); };
await page.goto(`http://localhost:3000/instructors/syllabi-list/${DRAFT}?mode=edit`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(6000);
// Open SAM and navigate to the target section.
const badge = page.locator("button").filter({ hasText: /Review\s*\d+/ }).first();
if (await badge.count()) { await badge.click(); await page.waitForTimeout(1000); }
const reviewSections = page.getByRole("button", { name: "Review sections" }).first();
if (await reviewSections.count()) { await reviewSections.click(); await page.waitForTimeout(2000); }
if (SECTION) {
  const btn = page.getByRole("button", { name: new RegExp(SECTION, "i") }).first();
  if (await btn.count()) { await btn.click(); await page.waitForTimeout(2500); }
}
const accept = page.getByRole("button", { name: "Accept", exact: true }).first();
log("acceptButtons=" + await page.getByRole("button", { name: "Accept", exact: true }).count());
await accept.waitFor({ state: "visible", timeout: 15000 });
await accept.click();
await page.waitForTimeout(6000);
log("applyCalls=" + JSON.stringify(applyCalls));
log("badgeAfter=" + JSON.stringify(await page.locator("button").filter({ hasText: /Review\s*\d+|SAM/ }).allTextContents()));
report.applyCalls = applyCalls;
report.dom = await page.evaluate(() => {
  const q = s => [...document.querySelectorAll(s)];
  return {
    diffPanels: q(".rich-text-content, [class*=diff]").filter(e => /Current|Suggested/.test(e.textContent ?? "")).length,
    acceptButtons: q("button").filter(b => b.textContent.trim() === "Accept").length,
    bodyTail: document.body.innerText.slice(-900),
    tableCount: q("table").length,
  };
});
report.consoleErrors = errors;
fs.writeFileSync(`${OUT}/${TAG}-accept.json`, JSON.stringify(report, null, 2));
await page.screenshot({ path: `${OUT}/${TAG}-accept.png`, fullPage: false });
log("screenshot saved");
await browser.close();
