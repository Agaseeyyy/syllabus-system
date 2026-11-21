// Read-only screenshot of the Week 3 (row 2) suggestion diff, TEST fixture only.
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
await page.goto(`http://localhost:3000/instructors/syllabi-list/${FIXTURE}?mode=edit`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(5000);
const sam = page.getByRole("button", { name: "SAM" }).first();
if (await sam.count()) { await sam.click(); await page.waitForTimeout(1500); }
const review = page.getByRole("button", { name: "Review sections" }).first();
if (await review.count()) { await review.click(); await page.waitForTimeout(2500); }
const reviewBadge = page.getByRole("button", { name: /Review 1/ }).first();
if (await reviewBadge.count()) { await reviewBadge.click(); await page.waitForTimeout(2500); }
const select = page.locator("select").first();
if (await select.count()) await select.selectOption("1");
await page.waitForTimeout(1500);
const text = await page.evaluate(() => document.body.innerText || "");
const lines = text.split("\n").filter(line => /Week|Computer System|Fundamentals|suggest|change/i.test(line)).slice(0, 40);
const shot = `${RECORDS}/L2-week3-row2.png`;
await page.screenshot({ path: shot });
fs.writeFileSync(`${RECORDS}/ui-week3-row2.json`, JSON.stringify({ lines }, null, 2));
console.log(JSON.stringify({ lines }, null, 2));
await browser.close();
