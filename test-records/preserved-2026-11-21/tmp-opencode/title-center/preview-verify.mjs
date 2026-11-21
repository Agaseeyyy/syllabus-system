import { chromium } from "playwright";
import fs from "node:fs";

const COOKIE_HEADER = fs.readFileSync("/tmp/opencode/title-center/cookies.txt", "utf8").trim();
const cookies = COOKIE_HEADER.split(";").map(pair => {
  const idx = pair.indexOf("=");
  return { name: pair.slice(0, idx).trim(), value: pair.slice(idx + 1).trim(), url: "http://localhost:3000" };
});
const URL = "http://localhost:3000/instructors/syllabi-list/cmwnaaw9n0003spse1hgwyl3y?mode=edit&section=sec-vars-ix-course-assessment-measures";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto(URL, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(6000);

const report = await page.evaluate(() => {
  const titles = [...document.querySelectorAll("p")].filter(p =>
    /RUBRIC/i.test(p.textContent ?? "") && p.querySelector("strong") && (p.getAttribute("style") ?? "").includes("text-align"));
  const ths = [...document.querySelectorAll("th")];
  const innerPCentered = ths.filter(th => {
    const p = th.querySelector("p.rich-text-content");
    return p && getComputedStyle(p).textAlign === "center";
  }).length;
  return {
    url: location.href,
    titleCount: titles.length,
    titles: titles.map(p => ({
      text: (p.textContent ?? "").trim(),
      inline: p.getAttribute("style"),
      computed: getComputedStyle(p).textAlign,
      strongComputed: p.querySelector("strong") ? getComputedStyle(p.querySelector("strong")).textAlign : null,
    })),
    allTitlesCentered: titles.length === 4 && titles.every(p => getComputedStyle(p).textAlign === "center"),
    tableCount: document.querySelectorAll("table").length,
    thCount: ths.length,
    centeredThCount: ths.filter(th => getComputedStyle(th).textAlign === "center").length,
    centeredInnerPCount: innerPCentered,
    reviewButtons: [...new Set([...document.querySelectorAll("button")].filter(b => b.offsetParent !== null).map(b => b.textContent.trim()).filter(Boolean))]
      .filter(t => /review|accept|reject|submit/i.test(t)).slice(0, 10),
  };
});
console.log(JSON.stringify(report, null, 2));
fs.writeFileSync("/tmp/opencode/title-center/preview-verification.json", JSON.stringify(report, null, 2));
await page.screenshot({ path: "/tmp/opencode/title-center/preview-centered.png", fullPage: false });
console.log("screenshot: /tmp/opencode/title-center/preview-centered.png");
await browser.close();
