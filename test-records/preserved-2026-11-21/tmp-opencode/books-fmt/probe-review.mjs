import { chromium } from "playwright";
import fs from "fs";

const jar = fs.readFileSync("/tmp/opencode/books-fmt/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => {
  const i = pair.indexOf("=");
  return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" };
});
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
await context.addCookies(cookies);
const page = await context.newPage();
const url = "http://localhost:3000/instructors/syllabi-list/cmwndkqd80001x5sed52z5jsp?mode=edit";
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(4000);

const reviewBtn = page.getByRole("button", { name: /Review 9/ }).first();
console.log("review button count:", await page.getByRole("button", { name: /Review 9/ }).count());
await reviewBtn.click();
await page.waitForTimeout(2500);
console.log("url after review click:", page.url());
console.log("=== BODY TEXT (first 5000) ===");
console.log((await page.locator("body").innerText()).slice(0, 5000));
for (const m of ["Bhardwaj", "Sharma", "3G E", "Books", "SUGGESTED ADDITIONAL REFERENCES", "Suggested Additional References", "biblionumber"]) {
  console.log(m, "->", await page.locator(`text=${m}`).count());
}
await page.screenshot({ path: "/tmp/opencode/books-fmt/review-open.png", fullPage: true });
await browser.close();
