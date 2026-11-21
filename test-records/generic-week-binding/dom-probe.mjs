import { chromium } from "playwright";
import fs from "node:fs";
const DIR = "/tmp/opencode/generic-week-binding";
const jar = fs.readFileSync(`${DIR}/cookies.txt`, "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0,i).trim(), value: pair.slice(i+1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
await page.goto("http://localhost:3000/instructors/syllabi-list/scope_ui_fix_it101_20261121?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(5000);
const sam = page.getByRole("button", { name: "SAM" }).first();
if (await sam.count()) { await sam.click(); await page.waitForTimeout(1500); }
const review = page.getByRole("button", { name: "Review sections" }).first();
if (await review.count()) { await review.click(); await page.waitForTimeout(2500); }
const info = await page.evaluate(() => {
  const t = document.body.innerText || "";
  const hit = t.split("\n").filter(l => /suggest|review|change|computer system|proposed|current/i.test(l)).slice(0, 100);
  const nodes = [...document.querySelectorAll("[data-testid],[data-slot],[aria-label]")].map(e => ({ tag: e.tagName, id: e.getAttribute("data-testid"), slot: e.getAttribute("data-slot"), label: e.getAttribute("aria-label") })).filter(e => /suggest|diff|review|accept|reject/i.test(JSON.stringify(e))).slice(0, 60);
  return { hit, nodes, len: t.length };
});
console.log(JSON.stringify(info, null, 2).slice(0, 6000));
await browser.close();
