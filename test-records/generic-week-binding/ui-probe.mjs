// UI sequence probe for §73 (TEST fixture only). Captures the neutral
// section_choice card and the job id from the submit response.
// Usage: node ui-probe.mjs LABEL "instruction" [scopeKey]
import { chromium } from "playwright";
import fs from "node:fs";

const DIR = "/tmp/opencode/generic-week-binding";
const RECORDS = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/test-records/generic-week-binding";
const FIXTURE = "scope_ui_fix_it101_20261121";
const [label, instruction, scopeKey] = process.argv.slice(2);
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
page.on("console", m => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 300)); });
page.on("pageerror", e => consoleErrors.push("PAGEERROR " + e.message.slice(0, 300)));
let jobId = null;
page.on("response", async response => {
  if (/\/api\/v1\/ai\/generate-syllabus$/.test(response.url()) && response.request().method() === "POST") {
    try { jobId = (await response.json()).jobId ?? null; } catch { /* ignore */ }
  }
});
await page.goto(`http://localhost:3000/instructors/syllabi-list/${FIXTURE}?mode=edit`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(4000);
const sam = page.getByRole("button", { name: "SAM" }).first();
if (await sam.count()) { await sam.click(); await page.waitForTimeout(2000); }
await page.locator("#sam-instruction").fill(instruction);
if (scopeKey) {
  const trigger = page.getByText("Auto", { exact: true }).last();
  if (await trigger.count()) {
    await trigger.click();
    await page.waitForTimeout(400);
    const option = page.getByText(new RegExp(scopeKey, "i")).last();
    if (await option.count()) await option.click();
  }
}
await page.screenshot({ path: `${DIR}/${label}-before.png` });

const state = () => page.evaluate(() => {
  const text = document.body.innerText || "";
  return {
    clarification: text.includes("Clarification needed:"),
    choiceButtons: [...document.querySelectorAll("button")].map(b => b.textContent.trim())
      .filter(t => /^(Course Outline|Learning Plan)$/.test(t)),
    fixButtons: [...document.querySelectorAll("button")].map(b => b.textContent.trim())
      .filter(t => /Continue as|Change selection|Add .* to my selection/.test(t)),
    generating: /Generating syllabus update|Generating \d+ section/.test(text),
    destructive: [...document.querySelectorAll('[role="alert"]')].some(el => /destructive|bg-destructive/.test(el.className)),
    alerts: [...document.querySelectorAll('[role="alert"]')].map(el => el.textContent.trim().slice(0, 260)),
    statuses: [...document.querySelectorAll('[role="status"]')].map(el => el.textContent.trim().slice(0, 160)),
  };
});

const send = page.locator('button[aria-label="Generate syllabus update"], button[aria-label="Generate selected sections"]').last();
if (!(await send.count())) throw new Error("generate button not found");
await send.click();

const frames = [];
const deadline = Date.now() + 90000;
let lastSignature = "";
while (Date.now() < deadline) {
  await page.waitForTimeout(1000);
  const s = await state();
  const sig = JSON.stringify(s);
  if (sig !== lastSignature) {
    frames.push({ at: new Date().toISOString(), ...s });
    const shot = `${DIR}/${label}-frame-${frames.length}.png`;
    await page.screenshot({ path: shot });
    s.shot = shot;
    console.log(JSON.stringify({ frame: frames.length, ...s }));
    lastSignature = sig;
    if (s.clarification && s.choiceButtons.length > 0) {
      await page.waitForTimeout(2000);
      const settled = await state();
      frames.push({ at: new Date().toISOString(), settled: true, ...settled });
      await page.screenshot({ path: `${DIR}/${label}-settled.png` });
      break;
    }
  }
}
const report = { label, instruction, fixture: FIXTURE, scopeKey: scopeKey ?? null, jobId, frames, consoleErrors };
for (const dir of [DIR, RECORDS]) fs.writeFileSync(`${dir}/ui-${label}.json`, JSON.stringify(report, null, 2));
await browser.close();
console.log("DONE " + label + " jobId=" + jobId);
