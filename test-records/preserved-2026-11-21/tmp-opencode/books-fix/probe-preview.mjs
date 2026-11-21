import { chromium } from "playwright";
import fs from "node:fs";

const jar = fs.readFileSync("/tmp/opencode/books-fix/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => {
  const i = pair.indexOf("=");
  return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" };
});
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
const URL = "http://localhost:3000/instructors/syllabi-list/cmwndkqd80001x5sed52z5jsp?mode=edit";
await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(6000);
console.log("URL", page.url());
const buttons = await page.evaluate(() => [...document.querySelectorAll("button")].filter(b => b.offsetParent !== null).map(b => b.textContent.trim()).filter(Boolean).slice(0, 60));
console.log("BUTTONS", JSON.stringify(buttons));
const reviewBtn = page.getByRole("button", { name: /Review\s*\d+/ }).first();
if (await reviewBtn.count()) {
  console.log("CLICK review button:", await reviewBtn.textContent());
  await reviewBtn.click();
  await page.waitForTimeout(4000);
}
const body = (await page.locator("body").innerText()).slice(0, 2500);
console.log("=== BODY ===\n" + body);
console.log("BUTTONS2", JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("button")].filter(b => b.offsetParent !== null).map(b => b.textContent.trim()).filter(Boolean).slice(0, 60))));
await page.screenshot({ path: "/tmp/opencode/books-fix/test-records/books-fix/preview-probe.png", fullPage: false });
await browser.close();
