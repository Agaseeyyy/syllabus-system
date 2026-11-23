import { chromium } from "playwright";
import fs from "node:fs";

const jar = fs.readFileSync("/tmp/opencode/dlo-ordered-list/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map((pair) => {
  const i = pair.indexOf("=");
  return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" };
});
const cloneId = process.env.CLONE_ID || "cmwth3td80000c9see8ual83z"; // L1/L2 IT 101 clone
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1400 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto(`http://localhost:3000/instructors/syllabi-list/${cloneId}?mode=edit`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(6000);
const sam = page.getByRole("button", { name: "SAM" }).first();
if (await sam.count()) { await sam.click(); await page.waitForTimeout(4000); }
const buttons = await page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.offsetParent !== null).map((b) => b.textContent.trim()).filter(Boolean).slice(0, 80));
const body = (await page.locator("body").innerText()).slice(0, 4000);
const olStats = await page.evaluate(() => ({
  olCount: document.querySelectorAll("ol").length,
  liCount: document.querySelectorAll("ol li").length,
  olHtml: [...document.querySelectorAll("ol")].slice(0, 3).map((n) => n.outerHTML.slice(0, 600)),
}));
console.log("BUTTONS", JSON.stringify(buttons));
console.log("OL STATS", JSON.stringify(olStats));
console.log("BODY\n" + body);
await page.screenshot({ path: "/tmp/opencode/dlo-ordered-list/review-clone.png", fullPage: false });
await browser.close();
