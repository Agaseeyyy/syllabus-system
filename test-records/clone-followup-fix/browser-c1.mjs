import { chromium } from "playwright";
import fs from "node:fs";
const jar = fs.readFileSync("./cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
const log = [];
page.on("console", m => log.push(`${m.type()}: ${m.text().slice(0, 300)}`));
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwr92abv00017useulr8rafz?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(5000);
await page.getByRole("button", { name: /SAM/i }).first().click();
await page.waitForTimeout(1200);
await page.getByRole("button", { name: "Auto" }).first().click();
await page.waitForTimeout(500);
await page.getByRole("option", { name: "V. LEARNING PLAN" }).click().catch(async () => { await page.getByText("V. LEARNING PLAN", { exact: true }).last().click(); });
await page.locator("#sam-instruction").click();
await page.waitForTimeout(500);
let scope = "";
try { scope = await page.locator("button[data-slot='multi-select-trigger']").first().innerText(); } catch { scope = "(trigger not visible)"; }
if (!await page.locator("#sam-instruction").isVisible()) { await page.getByRole("button", { name: /SAM/i }).first().click(); await page.waitForTimeout(800); }
log.push("SCOPE=" + scope.replace(/\n/g, " "));
await page.locator("#sam-instruction").fill("Add reference citations for Weeks 6-7 in the Learning Plan.");
const gen = page.getByRole("button", { name: "Generate selected sections" }).first();
const genCount = await gen.count();
log.push("GEN_BUTTON=" + genCount);
await (genCount ? gen : page.getByRole("button", { name: "Generate syllabus update" })).click();
log.push("SUBMITTED at " + new Date().toISOString());
let found = null;
for (let i = 0; i < 60; i++) {
  await page.waitForTimeout(3000);
  const text = await page.locator("body").innerText();
  for (const marker of ["Not all candidate books could be included", "Not all selected books could be included", "No verified citation could be proposed"]) {
    if (text.includes(marker)) { found = marker; break; }
  }
  if (found) break;
  if (/generation failed|could not be validated|No content changed/i.test(text) && i > 4) { found = "terminal-no-card"; break; }
  if (i % 10 === 0) log.push(`poll ${i}: card=${Boolean(found)}`);
}
const bodyText = await page.locator("body").innerText();
fs.writeFileSync("browser-c1-body.txt", bodyText);
fs.writeFileSync("browser-c1-console.json", JSON.stringify(log, null, 2));
await page.screenshot({ path: "browser-c1-card.png" });
// Scroll to the learning-plan grid (Week 6-7) and capture citation rendering.
const week67 = page.getByText("Weeks 6-7", { exact: true }).first();
if (await week67.count()) { await week67.scrollIntoViewIfNeeded(); await page.waitForTimeout(600); }
await page.screenshot({ path: "browser-c1-grid.png" });
console.log(JSON.stringify({ scope, found, bodyTail: bodyText.slice(-1600), log: log.slice(-10) }, null, 2));
await browser.close();
