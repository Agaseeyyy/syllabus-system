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
await page.goto("http://127.0.0.1:3000/instructors/syllabi-list/title_gate_fix_ita315_week67?mode=edit", {
  waitUntil: "domcontentloaded", timeout: 60000,
});
await page.waitForTimeout(5000);
const sam = page.getByRole("button", { name: "SAM" }).first();
if (await sam.count()) { await sam.click(); await page.waitForTimeout(2500); }

const text = await page.evaluate(() => document.body.innerText || "");
const lines = text.split("\n").filter(line =>
  /not all selected|selected book|verified citations|unsupported|Weeks 6-7|needs assessment|Evaluating research|review|requested/i.test(line)
).slice(0, 40);
fs.writeFileSync(`${OUT}/${label}-ui-lines.json`, JSON.stringify(lines, null, 2));
await page.screenshot({ path: `${OUT}/${label}-ui-sam.png`, fullPage: false });

const weekLocator = page.getByText("Weeks 6-7", { exact: false }).first();
let weekShot = "no locator";
if (await weekLocator.count()) {
  try {
    await weekLocator.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    const row = weekLocator.locator("xpath=ancestor::tr[1]");
    if (await row.count()) {
      await row.screenshot({ path: `${OUT}/${label}-week67-row.png` });
      weekShot = "row screenshot saved";
    } else {
      await page.screenshot({ path: `${OUT}/${label}-week67-row.png`, fullPage: false });
      weekShot = "viewport screenshot saved (no tr ancestor)";
    }
  } catch (error) { weekShot = "error: " + error.message.slice(0, 120); }
}
console.log(JSON.stringify({ label, lines, weekShot }, null, 2));
await browser.close();
