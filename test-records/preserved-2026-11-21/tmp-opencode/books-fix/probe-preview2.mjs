import { chromium } from "playwright";
import fs from "node:fs";

const jar = fs.readFileSync("/tmp/opencode/books-fix/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwndkqd80001x5sed52z5jsp?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(7000);
const info = await page.evaluate(() => ({
  anchors: [...document.querySelectorAll("a")].filter(a => a.offsetParent !== null).map(a => ({ text: a.textContent.trim(), href: a.getAttribute("href") })).slice(0, 40),
  reviewish: [...document.querySelectorAll("*")].filter(el => el.children.length === 0 && /review|proposal|suggest/i.test(el.textContent ?? "")).map(el => el.tagName + ":" + el.textContent.trim()).slice(0, 40),
  bodyHasReview: /review/i.test(document.body.innerText),
}));
console.log(JSON.stringify(info, null, 2));
await browser.close();
