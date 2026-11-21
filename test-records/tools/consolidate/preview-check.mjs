// NON-MUTATING preview probe. Opens Review -> Review sections -> target section,
// reads rendered suggestion DOM shapes, screenshots. NEVER clicks
// Accept/Reject/Apply/dismiss on a suggestion.
// Usage: node preview-check.mjs <TAG> <draftId> <sectionRegex>
import { chromium } from "playwright";
import fs from "node:fs";
const [TAG, DRAFT, SECTION] = process.argv.slice(2);
const jar = fs.readFileSync("/tmp/opencode/consolidate/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const OUT = "/tmp/opencode/consolidate";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
const report = { tag: TAG, draft: DRAFT, section: SECTION, steps: [] };
const log = (m) => { report.steps.push(m); console.log(TAG, m); };
await page.goto(`http://localhost:3000/instructors/syllabi-list/${DRAFT}?mode=edit`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(6000);
log("URL " + page.url());

const review = page.getByRole("button", { name: /Review\s*\d+/ }).first();
try { await review.waitFor({ state: "visible", timeout: 20000 }); log("review visible"); } catch (e) { log("review wait failed: " + e.message.slice(0, 100)); }
log("reviewButtons=" + await review.count());
if (await review.count()) { await review.click(); await page.waitForTimeout(2000); }

const reviewSections = page.getByRole("button", { name: "Review sections" }).first();
try { await reviewSections.waitFor({ state: "visible", timeout: 15000 }); log("reviewSections visible"); } catch (e) { log("reviewSections wait failed: " + e.message.slice(0, 100)); }
log("reviewSectionsCount=" + await reviewSections.count());
if (await reviewSections.count()) { await reviewSections.click(); await page.waitForTimeout(2500); }
log("URL_AFTER=" + page.url());

const sectionBtn = page.getByRole("button", { name: new RegExp(SECTION, "i") }).first();
log("sectionButtons=" + await sectionBtn.count());
if (await sectionBtn.count()) { await sectionBtn.click(); await page.waitForTimeout(3500); }
log("URL_SECTION=" + page.url());

report.dom = await page.evaluate(() => {
  const q = (sel) => [...document.querySelectorAll(sel)];
  const strongBooks = q("strong").filter(s => /^books$/i.test((s.textContent ?? "").trim()));
  const listEnvelopes = q("ul,ol").filter(u => /data-list-style/i.test(u.outerHTML)).map(u => ({
    tag: u.tagName, attrs: [...u.attributes].map(a => `${a.name}="${a.value}"`).join(" "),
    li: u.querySelectorAll("li").length, text: (u.textContent ?? "").trim().slice(0, 140),
  }));
  const tables = q("table").map(t => ({
    thead: t.querySelectorAll("thead").length, th: t.querySelectorAll("th").length,
    td: t.querySelectorAll("td").length,
    centerStyle: (t.outerHTML.match(/text-align:\s*center/gi) ?? []).length,
  }));
  // centered bold title paragraphs anywhere in review panels
  const titles = q("p").filter(p => /text-align:\s*center/i.test(p.getAttribute("style") ?? "") &&
    /<(strong|b)\b/i.test(p.innerHTML)).map(p => p.textContent.trim().slice(0, 120));
  const reviewPanels = q(".rich-text-content, [data-suggestion], [class*=diff]").map(el => ({
    cls: el.className, tag: el.tagName,
    books: /<strong>\s*books\s*<\/strong>/i.test(el.innerHTML),
    ul: (el.innerHTML.match(/<ul\b/gi) ?? []).length,
    table: (el.innerHTML.match(/<table\b/gi) ?? []).length,
    text: (el.textContent ?? "").trim().slice(0, 200),
  })).filter(e => e.books || e.ul || e.table || /Bhardwaj|Verma|RUBRIC|Books/i.test(e.text)).slice(0, 20);
  return {
    url: location.href,
    strongBooksCount: strongBooks.length,
    listEnvelopes, tables, centeredBoldTitles: titles,
    reviewPanels,
    acceptButtonsPresent: q("button").filter(b => /Accept field|Accept all|Reject field|Reject all|Apply/i.test(b.textContent ?? "")).map(b => b.textContent.trim()).slice(0, 12),
    bodyTail: document.body.innerText.slice(-1200),
  };
});
fs.writeFileSync(`${OUT}/${TAG}-preview.json`, JSON.stringify(report, null, 2));
await page.screenshot({ path: `${OUT}/${TAG}-preview.png`, fullPage: false });
log("screenshot saved; NO accept/reject/apply/dismiss clicks performed");
await browser.close();
