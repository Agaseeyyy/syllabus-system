import { chromium } from "playwright";
import fs from "fs";
const jar = fs.readFileSync("/tmp/opencode/books-fmt/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(p => { const i = p.indexOf("="); return { name: p.slice(0,i).trim(), value: p.slice(i+1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwndkqd80001x5sed52z5jsp?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(4000);
const hits = page.locator("text=/Review/");
console.log("text hits:", await hits.count());
for (let i = 0; i < Math.min(await hits.count(), 3); i++) {
  console.log("--- hit", i, "outerHTML:", (await hits.nth(i).evaluate(el => el.outerHTML)).slice(0, 1200));
  console.log("--- parent:", (await hits.nth(i).evaluate(el => el.parentElement?.outerHTML)).slice(0, 2000));
}
await browser.close();
