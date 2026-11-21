import { chromium } from "playwright";
import fs from "node:fs";

const COOKIE_HEADER = fs.readFileSync("/tmp/opencode/title-center/cookies.txt", "utf8").trim();
const cookies = COOKIE_HEADER.split(";").map(pair => {
  const idx = pair.indexOf("=");
  return { name: pair.slice(0, idx).trim(), value: pair.slice(idx + 1).trim(), url: "http://localhost:3000" };
});
const URL = "http://localhost:3000/instructors/syllabi-list/cmwnaaw9n0003spse1hgwyl3y?mode=edit&section=sec-vars-ix-course-assessment-measures";

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
await context.addCookies(cookies);
const page = await context.newPage();
page.on("console", m => { if (m.type() === "error") console.log("CONSOLE ERR:", m.text().slice(0, 200)); });
await page.goto(URL, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);

console.log("TITLE:", await page.title());
const buttons = await page.locator("button:visible").allTextContents();
console.log("BUTTONS:", JSON.stringify([...new Set(buttons.map(b => b.trim()).filter(Boolean))].slice(0, 60)));

const info = await page.evaluate(() => {
  const all = [...document.querySelectorAll("p.rich-text-content")];
  const titles = all.filter(p => /RUBRIC/i.test(p.textContent ?? "") && p.querySelector("strong"));
  return {
    totalRichP: all.length,
    titleCount: titles.length,
    titles: titles.slice(0, 10).map(p => ({
      text: (p.textContent ?? "").trim().slice(0, 90),
      tag: p.tagName,
      inline: p.getAttribute("style"),
      computed: getComputedStyle(p).textAlign,
      parentTag: p.parentElement?.tagName,
      parentInline: p.parentElement?.getAttribute("style"),
    })),
    tableCount: document.querySelectorAll("table").length,
    thCount: document.querySelectorAll("th").length,
  };
});
console.log("DOM INFO:", JSON.stringify(info, null, 2).slice(0, 4000));
await page.screenshot({ path: "/tmp/opencode/title-center/preview-explore.png", fullPage: false });
console.log("screenshot saved");
await browser.close();
