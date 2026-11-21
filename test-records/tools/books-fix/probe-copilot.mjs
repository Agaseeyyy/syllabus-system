import { chromium } from "playwright";
import fs from "node:fs";
const jar = fs.readFileSync("/tmp/opencode/books-fix/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwndkqd80001x5sed52z5jsp?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(6000);
const sam = page.getByRole("button", { name: "SAM" }).first();
console.log("SAM count", await sam.count());
if (await sam.count()) { await sam.click(); await page.waitForTimeout(4000); }
const buttons = await page.evaluate(() => [...document.querySelectorAll("button")].filter(b => b.offsetParent !== null).map(b => b.textContent.trim()).filter(Boolean).slice(0, 70));
const body = (await page.locator("body").innerText()).slice(0, 3000);
console.log("BUTTONS", JSON.stringify(buttons));
console.log("BODY\n" + body);
await page.screenshot({ path: "/tmp/opencode/books-fix/test-records/books-fix/copilot-open.png", fullPage: false });
await browser.close();
