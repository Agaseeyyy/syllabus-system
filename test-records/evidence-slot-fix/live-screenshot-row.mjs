import { chromium } from "playwright";
import fs from "node:fs";

const OUT = process.env.OUT_DIR || "/tmp/opencode/evidence-slot-fix/live";
const jar = fs.readFileSync(process.env.COOKIE_JAR || "/tmp/opencode/evidence-slot-fix/cookies.txt", "utf8").trim();
const label = process.argv[2] || "L1";
const cookies = jar.split(";").map(pair => {
  const i = pair.indexOf("=");
  return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://127.0.0.1:3000" };
});
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
await page.goto("http://127.0.0.1:3000/instructors/syllabi-list/title_gate_fix_ita315_week67?mode=edit&section=sec-loop-v-learning-plan", {
  waitUntil: "domcontentloaded", timeout: 60000,
});
await page.waitForTimeout(10000);

const sam = page.getByRole("button", { name: "SAM" }).first();
if (await sam.count()) { await sam.click(); await page.waitForTimeout(1500); }

const lp = page.getByText("V. LEARNING PLAN", { exact: false }).first();
const nav = await lp.count() ? "clicked" : "not found";
if (await lp.count()) { await lp.click(); await page.waitForTimeout(2500); }

let clicks = [];
const selects = page.locator("select");
let rowSelect = null;
for (let index = 0; index < await selects.count(); index++) {
  const candidate = selects.nth(index);
  const options = await candidate.locator("option").allTextContents();
  if (options.some(option => /^Row \d+ of 13/.test(option.trim()))) { rowSelect = candidate; break; }
}
if (rowSelect) {
  const options = await rowSelect.locator("option").allTextContents();
  const target = options.find(option => /^Row 4 of 13/.test(option.trim())) || options[3];
  if (target) { await rowSelect.selectOption({ label: target.trim() }); clicks.push(target.trim()); }
}
await page.waitForTimeout(2500);

const state = await page.evaluate(() => {
  const ind = [...document.querySelectorAll("*")].find(e =>
    e.childElementCount === 0 && /^Row \d+ of 13$/.test((e.textContent || "").trim()));
  const body = document.body.innerText || "";
  return { rowIndicator: ind?.textContent ?? null, bodyHasW67: body.includes("Weeks 6-7"),
    bodyHasCaseStudies: body.toLowerCase().includes("case studies in needs assessment"),
    bodyHasRefusal: /verified citations|not all selected|unsupported/i.test(body) };
});
await page.screenshot({ path: `${OUT}/${label}-week67-card.png`, fullPage: false });
fs.writeFileSync(`${OUT}/${label}-week67-card-info.json`, JSON.stringify({ nav, clicks, state }, null, 2));
console.log(JSON.stringify({ label, nav, clicks, state }, null, 2));
await browser.close();
