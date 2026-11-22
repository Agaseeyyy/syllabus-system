import { chromium } from "playwright";
import fs from "node:fs";
const jar = fs.readFileSync("./cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwr92abv00017useulr8rafz?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(5000);
const review = page.getByRole("button", { name: /Review \d+/ }).first();
console.log("review count", await review.count());
if (await review.count()) { await review.click(); await page.waitForTimeout(3000); }
const text = await page.locator("body").innerText();
fs.writeFileSync("browser-review-body.txt", text);
console.log("URL", page.url());
console.log("TAIL", text.slice(-3000));
await page.screenshot({ path: "browser-review.png" });
await browser.close();
