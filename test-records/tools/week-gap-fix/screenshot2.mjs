import { chromium } from "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright/index.mjs";
import fs from "node:fs";

const cookieJar = fs.readFileSync("/tmp/opencode/week-gap-fix/cookies.txt", "utf8").trim();
const cookies = cookieJar.split("; ").map(pair => {
  const idx = pair.indexOf("=");
  return { name: pair.slice(0, idx), value: pair.slice(idx + 1), domain: "localhost", path: "/" };
});
const draftId = process.argv[2] ?? "weekgap_test_it101_20261121";
const label = process.argv[3] ?? "preview";
let browser;
try { browser = await chromium.launch({ headless: true }); }
catch (e) { browser = await chromium.launch({ headless: true, executablePath: "/usr/bin/brave-browser" }); }
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto(`http://localhost:3000/instructors/syllabi-list/${draftId}`, { waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(6000);
const path = `/tmp/opencode/week-gap-fix/${label}.png`;
await page.screenshot({ path, fullPage: true });
page.on("console",m=>{if(m.type()==="error")console.error("PAGEERR",m.text().slice(0,200))});
const text = await page.locator("body").innerText();
const week8Index = text.indexOf("Professional Standards, Ethics, and Societal Impact");
console.log(JSON.stringify({
  label, draftId, screenshot: path, title: await page.title(),
  hasWeek8: week8Index >= 0,
  week8Snippet: week8Index >= 0 ? text.slice(week8Index, week8Index + 700) : null,
  kohaLinks: (text.match(/biblionumber=\d+/g) ?? []).length,
}));
await browser.close();
