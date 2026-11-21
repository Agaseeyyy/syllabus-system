// NON-MUTATING preview probe (DOM-based). Opens Review -> Review sections ->
// target section using DOM clicks on NAVIGATION controls only. Never clicks
// Accept/Reject/Apply/dismiss on a suggestion.
// Usage: node preview-check2.mjs <TAG> <draftId> <sectionRegex>
import { chromium } from "playwright";
import fs from "node:fs";
const [TAG, DRAFT, SECTION] = process.argv.slice(2);
const jar = fs.readFileSync("/tmp/opencode/sweep-fix/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const OUT = "/tmp/opencode/sweep-fix";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
const report = { tag: TAG, draft: DRAFT, section: SECTION, steps: [] };
const log = (m) => { report.steps.push(m); console.log(TAG, m); };
const clickByText = async (re, label) => {
  const ok = await page.evaluate((src) => {
    const rx = new RegExp(src, "i");
    const btn = [...document.querySelectorAll("button")].find(b => rx.test((b.textContent ?? "").trim()));
    if (!btn) return false;
    btn.click();
    return true;
  }, re.source);
  log(`${label} click=${ok}`);
  await page.waitForTimeout(2500);
  return ok;
};
await page.goto(`http://localhost:3000/instructors/syllabi-list/${DRAFT}?mode=edit`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(7000);
log("URL " + page.url());
await clickByText(/^Review\s*\d+$/, "review");
await clickByText(/^Review sections$/, "reviewSections");
log("URL_AFTER=" + page.url());
// "Review sections" already navigates to the target suggestion section.
// An extra section click collapses the diff panel, so do not click again.
await page.waitForTimeout(2000);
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
  const titles = q("p").filter(p => /text-align:\s*center/i.test(p.getAttribute("style") ?? "") &&
    /<(strong|b)\b/i.test(p.innerHTML)).map(p => p.textContent.trim().slice(0, 120));
  const reviewPanels = q(".rich-text-content, [data-suggestion], [class*=diff]").map(el => ({
    cls: (el.className || "").toString().slice(0, 90), tag: el.tagName,
    books: /<strong>\s*books\s*<\/strong>/i.test(el.innerHTML),
    ul: (el.innerHTML.match(/<ul\b/gi) ?? []).length,
    table: (el.innerHTML.match(/<table\b/gi) ?? []).length,
    text: (el.textContent ?? "").trim().slice(0, 200),
  })).filter(e => e.books || e.ul || e.table || /Books|RUBRIC|Sharma|Rangisetti/i.test(e.text)).slice(0, 20);
  return {
    url: location.href,
    strongBooksCount: strongBooks.length,
    listEnvelopes, tables, centeredBoldTitles: titles, reviewPanels,
    acceptButtonsPresent: q("button").filter(b => /Accept field|Accept all|Reject field|Reject all|Apply/i.test(b.textContent ?? "")).map(b => b.textContent.trim()).slice(0, 12),
    bodyTail: document.body.innerText.slice(-1000),
  };
});
fs.writeFileSync(`${OUT}/${TAG}-preview.json`, JSON.stringify(report, null, 2));
await page.screenshot({ path: `${OUT}/${TAG}-preview.png`, fullPage: false });
log("screenshot saved; NO accept/reject/apply/dismiss clicks performed");
await browser.close();
