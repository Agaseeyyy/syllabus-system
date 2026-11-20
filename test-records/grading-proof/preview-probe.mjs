// Grading-proof: NON-MUTATING review UI probe for the generated grading proposal.
// NEVER clicks Accept/Reject/Apply/dismiss on a suggestion.
import { chromium } from "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright/index.mjs";
import fs from "node:fs";
const OUT = "/tmp/opencode/grading-proof";
const DRAFT = "cmwox7n08000hlasezq433nj4";
const SECTION = "grading";
const jar = fs.readFileSync(`${OUT}/cookies.txt`, "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
const errors = [];
page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
page.on("pageerror", e => errors.push("PAGEERROR: " + e.message.slice(0, 300)));
const report = { draft: DRAFT, steps: [] };
const log = (m) => { report.steps.push(m); console.log("PREVIEW", m); };
await page.goto(`http://localhost:3000/instructors/syllabi-list/${DRAFT}?mode=edit`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(14000);
log("URL " + page.url());
const samBtn = page.getByRole("button", { name: /^SAM$/i }).first();
log("samButtons=" + await samBtn.count());
if (await samBtn.count()) { await samBtn.click(); await page.waitForTimeout(3000); }
const badgeLoc = page.locator("button").filter({ hasText: /Review\s*\d+/ });
log("badgeTexts=" + JSON.stringify(await badgeLoc.allTextContents()));
const reviewBtn = badgeLoc.first();
if (await reviewBtn.count()) { await reviewBtn.click(); await page.waitForTimeout(1800); }
const reviewSections = page.getByRole("button", { name: "Review sections" }).first();
if (await reviewSections.count()) { log("reviewSections visible"); await reviewSections.click(); await page.waitForTimeout(2500); }
else log("NO 'Review sections' button");
log("URL_AFTER=" + page.url());
const sectionBtn = page.getByRole("button", { name: new RegExp(SECTION, "i") }).first();
log("sectionButtons=" + await sectionBtn.count());
if (await sectionBtn.count()) { await sectionBtn.click(); await page.waitForTimeout(3500); }
report.dom = await page.evaluate(() => {
  const q = (sel) => [...document.querySelectorAll(sel)];
  const panels = q(".rich-text-content, [data-suggestion], [class*=diff]").map(el => ({
    cls: String(el.className).slice(0, 120), tag: el.tagName,
    textLen: (el.textContent ?? "").trim().length,
    text: (el.textContent ?? "").trim().slice(0, 400),
    html: el.outerHTML.slice(0, 700),
  }));
  return {
    url: location.href,
    bodyTextSample: document.body.innerText.slice(0, 1200),
    bodyTail: document.body.innerText.slice(-1200),
    panelCount: panels.length,
    panels: panels.slice(0, 12),
    tableCount: q("table").length,
    gradingMatches: q("p, div, td, th").filter(e => /Class Standing|Examination|Project|TOTAL/i.test(e.textContent ?? "") && (e.textContent ?? "").trim().length < 300).slice(0, 12).map(e => ({ tag: e.tagName, text: e.textContent.trim().slice(0, 200) })),
  };
});
report.consoleErrors = errors;
fs.writeFileSync(`${OUT}/preview-report.json`, JSON.stringify(report, null, 2));
await page.screenshot({ path: `${OUT}/preview-grading.png`, fullPage: false });
log("screenshot saved; NO accept/reject/apply/dismiss clicks");
await browser.close();
