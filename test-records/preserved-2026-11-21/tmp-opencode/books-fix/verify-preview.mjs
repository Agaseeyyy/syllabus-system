import { chromium } from "playwright";
import fs from "node:fs";
const jar = fs.readFileSync("/tmp/opencode/books-fix/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const OUT = "/tmp/opencode/books-fix/test-records/books-fix";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
const log = (m) => console.log(m);
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwndkqd80001x5sed52z5jsp?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(6000);
log("URL " + page.url());

const review = page.getByRole("button", { name: /Review\s*\d+/ }).first();
try { await review.waitFor({ state: "visible", timeout: 25000 }); log("review visible"); } catch (e) { log("review wait failed: " + e.message.slice(0, 120)); }
log("reviewButtons=" + await review.count());
if (await review.count()) { await review.click(); await page.waitForTimeout(2500); }

const reviewSections = page.getByRole("button", { name: "Review sections" }).first();
try { await reviewSections.waitFor({ state: "visible", timeout: 15000 }); } catch (e) {}
log("reviewSections=" + await reviewSections.count());
if (await reviewSections.count()) { await reviewSections.click(); await page.waitForTimeout(2500); }
log("URL_AFTER=" + page.url());

const sectionBtn = page.getByRole("button", { name: /VI\.\s*SUGGESTED ADDITIONAL REFERENCES/i }).first();
log("sectionButtons=" + await sectionBtn.count());
if (await sectionBtn.count()) { await sectionBtn.click(); await page.waitForTimeout(3500); }
log("URL_SECTION=" + page.url());

const report = await page.evaluate(() => {
  const uls = [...document.querySelectorAll("ul")].map(ul => ({
    attrs: [...ul.attributes].map(a => `${a.name}="${a.value}"`).join(" "),
    liCount: ul.querySelectorAll("li").length,
    text: (ul.textContent ?? "").trim().slice(0, 220),
  })).filter(u => /data-list-style|Bhardwaj|3G E|Sharma/.test(u.attrs + u.text));
  const books = [...document.querySelectorAll("strong")].filter(s => /^Books$/i.test((s.textContent ?? "").trim()));
  const diffPanels = [...document.querySelectorAll("p,div,span")].filter(el => el.children.length === 0 && /Bhardwaj|3G E|Sharma/.test(el.textContent ?? "")).map(el => el.tagName + ":" + (el.textContent ?? "").trim().slice(0, 160));
  return {
    url: location.href,
    booksStrongCount: books.length,
    booksParents: books.map(s => s.parentElement?.outerHTML?.slice(0, 260)),
    uls,
    diffPanels: diffPanels.slice(0, 12),
    acceptButtons: [...document.querySelectorAll("button")].filter(b => /Accept field|Accept all|Reject field|Reject all/i.test(b.textContent ?? "")).map(b => b.textContent.trim()).slice(0, 12),
    bodyTail: document.body.innerText.slice(-2600),
  };
});
fs.writeFileSync(`${OUT}/preview-verification.json`, JSON.stringify(report, null, 2));
log("REPORT " + JSON.stringify({ url: report.url, booksStrongCount: report.booksStrongCount, uls: report.uls, diffPanels: report.diffPanels }, null, 2));
await page.screenshot({ path: `${OUT}/preview-verification.png`, fullPage: false });
log("screenshot saved; NO accept/reject/apply/dismiss clicks performed");
await browser.close();
