// Read-only UI screenshot of a pending bounded proposal (TEST fixture only).
// No Accept/Reject/Apply/Dismiss click; no generation run.
import { chromium } from "playwright";
import fs from "node:fs";

const DIR = "/tmp/opencode/generic-week-binding";
const RECORDS = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/test-records/generic-week-binding";
const FIXTURE = "scope_ui_fix_it101_20261121";
const jar = fs.readFileSync(`${DIR}/cookies.txt`, "utf8").trim();
const cookies = jar.split(";").map(pair => {
  const i = pair.indexOf("=");
  return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" };
});
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const consoleErrors = [];
page.on("pageerror", e => consoleErrors.push("PAGEERROR " + e.message.slice(0, 300)));
await page.goto(`http://localhost:3000/instructors/syllabi-list/${FIXTURE}?mode=edit`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(5000);
const sam = page.getByRole("button", { name: "SAM" }).first();
if (await sam.count()) { await sam.click(); await page.waitForTimeout(2500); }
// "Review sections" only navigates to the review surface; it does not accept,
// apply, reject, or dismiss anything.
const review = page.getByRole("button", { name: "Review sections" }).first();
if (await review.count()) { await review.click(); await page.waitForTimeout(2500); }
const text = await page.evaluate(() => document.body.innerText || "");
const matches = text.split("\n").filter(line => /week|learning plan|suggestion|review|proposal/i.test(line)).slice(0, 40);
await page.screenshot({ path: `${DIR}/L2-week3-filled.png`, fullPage: false });
fs.copyFileSync(`${DIR}/L2-week3-filled.png`, `${RECORDS}/L2-week3-filled.png`);
fs.writeFileSync(`${RECORDS}/ui-week3-screenshot.json`, JSON.stringify({ fixture: FIXTURE, matches, consoleErrors }, null, 2));
console.log(JSON.stringify({ matches, consoleErrors }, null, 2));
await browser.close();
