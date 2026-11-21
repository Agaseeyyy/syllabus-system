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
const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(5000);
console.log("status:", resp?.status(), "url:", page.url());
console.log("title:", await page.title());
const bodyText = (await page.locator("body").innerText()).slice(0, 3000);
console.log("=== BODY TEXT (first 3000) ===");
console.log(bodyText);
console.log("=== marker presence in DOM ===");
for (const m of ["Bhardwaj", "Sharma", "3G E", "Books", "SUGGESTED ADDITIONAL REFERENCES", "Suggested Additional References"]) {
  console.log(m, "->", await page.locator(`text=${m}`).count());
}
await page.screenshot({ path: "/tmp/opencode/books-fmt/preview-initial.png", fullPage: true });
await browser.close();
