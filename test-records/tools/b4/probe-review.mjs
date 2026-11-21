// B4: NON-MUTATING review UI probe. Opens the draft in edit mode (hydration path),
// reads the "Review N" badge, review cards, diff content and console errors, screenshots.
// NEVER clicks Accept/Reject/Apply/dismiss on a suggestion.
// Usage: node probe-review.mjs <TAG> <draftId> [sectionRegex]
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
const errors = [];
page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
page.on("pageerror", e => errors.push("PAGEERROR: " + e.message.slice(0, 300)));
const report = { tag: TAG, draft: DRAFT, steps: [] };
const log = (m) => { report.steps.push(m); console.log(TAG, m); };
await page.goto(`http://localhost:3000/instructors/syllabi-list/${DRAFT}?mode=edit`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(7000);
log("URL " + page.url());
const badgeLoc = page.locator("button").filter({ hasText: /Review\s*\d+/ });
log("badgeTexts=" + JSON.stringify(await badgeLoc.allTextContents()));
log("reviewButtons=" + await badgeLoc.count());

// The SAM toggle has aria-label "Open SAM"; click by visible badge text.
const reviewBtn = badgeLoc.first();
if (await reviewBtn.count()) { await reviewBtn.click(); await page.waitForTimeout(1800); }
const reviewSections = page.getByRole("button", { name: "Review sections" }).first();
if (await reviewSections.count()) { log("reviewSections visible"); await reviewSections.click(); await page.waitForTimeout(2500); }
else log("NO 'Review sections' button");
log("URL_AFTER=" + page.url());
log("acceptButtons=" + JSON.stringify(await page.getByRole("button", { name: /Accept|Apply/i }).allTextContents()));

// Navigate to the target section if requested (non-mutating).
if (SECTION) {
  const sectionBtn = page.getByRole("button", { name: new RegExp(SECTION, "i") }).first();
  log("sectionButtons=" + await sectionBtn.count());
  if (await sectionBtn.count()) { await sectionBtn.click(); await page.waitForTimeout(3500); }
}

report.dom = await page.evaluate(() => {
  const q = (sel) => [...document.querySelectorAll(sel)];
  const panels = q(".rich-text-content, [data-suggestion], [class*=diff]").map(el => ({
    cls: String(el.className).slice(0, 120), tag: el.tagName,
    textLen: (el.textContent ?? "").trim().length,
    text: (el.textContent ?? "").trim().slice(0, 260),
    html: el.outerHTML.slice(0, 500),
  }));
  const badges = q("button").filter(b => /Review\s*\d+/.test(b.textContent ?? "")).map(b => b.textContent.trim());
  const accept = q("button").filter(b => /Accept|Apply/i.test(b.textContent ?? "")).map(b => b.textContent.trim());
  return {
    url: location.href,
    bodyTextSample: document.body.innerText.slice(0, 1500),
    bodyTail: document.body.innerText.slice(-1500),
    badges, accept: accept.slice(0, 20),
    panelCount: panels.length,
    panels: panels.slice(0, 12),
    tableCount: q("table").length,
    stepperLabel: q("[class*=stepper]").map(e => e.textContent.trim().slice(0, 120)).slice(0, 5),
    objectObject: (document.body.innerText.match(/\[object Object\]/g) ?? []).length,
  };
});
report.consoleErrors = errors;
fs.writeFileSync(`${OUT}/${TAG}-preview.json`, JSON.stringify(report, null, 2));
await page.screenshot({ path: `${OUT}/${TAG}-preview.png`, fullPage: false });
log("screenshot saved; NO accept/reject/apply/dismiss clicks");
await browser.close();
