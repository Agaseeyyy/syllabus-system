import { chromium } from "playwright";
import fs from "node:fs";
const jar = fs.readFileSync("/tmp/opencode/dlo-ordered-list/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map((pair) => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1700, height: 1500 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwth3td80000c9see8ual83z?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(5000);
await page.getByRole("button", { name: "SAM" }).first().click();
await page.waitForTimeout(3000);
const review = page.getByRole("button", { name: /Review sections/i }).first();
console.log("review sections count", await review.count());
if (await review.count()) { await review.click(); await page.waitForTimeout(5000); }
const stats = await page.evaluate(() => ({
  olCount: document.querySelectorAll("ol").length,
  liCount: document.querySelectorAll("ol li").length,
  olHtml: [...document.querySelectorAll("ol")].slice(0,3).map(n=>n.outerHTML.slice(0,800)),
  dloMentions: (document.body.innerText.match(/Desired Learning Outcomes/gi)||[]).length,
  listStyleType: [...document.querySelectorAll("ol")].map(n=>getComputedStyle(n).listStyleType),
  markers: [...document.querySelectorAll("ol li")].map(n=>getComputedStyle(n,"::marker").content),
  body: document.body.innerText.slice(0,9000),
}));
console.log(JSON.stringify({olCount:stats.olCount, liCount:stats.liCount, olHtml:stats.olHtml, dloMentions:stats.dloMentions, listStyleType:stats.listStyleType, markers:stats.markers}, null, 2));
console.log("BODY\n"+stats.body);
await page.screenshot({ path: "/tmp/opencode/dlo-ordered-list/review-sections.png", fullPage: false });
await browser.close();
