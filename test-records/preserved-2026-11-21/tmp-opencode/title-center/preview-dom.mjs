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
await page.goto(URL, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);

const info = await page.evaluate(() => {
  const needle = /RUBRIC/i;
  const all = [...document.querySelectorAll("p, strong, div")];
  const hits = all.filter(el => needle.test(el.textContent ?? "") && el.children.length <= 2 && (el.textContent ?? "").length < 160);
  // keep the deepest unique hits with a <strong>
  const withStrong = hits.filter(el => el.querySelector("strong") && el.tagName === "P");
  const strongs = [...document.querySelectorAll("strong")].filter(s => needle.test(s.textContent ?? ""));
  const report = (el) => ({
    tag: el.tagName,
    cls: (el.className || "").toString().slice(0, 80),
    text: (el.textContent ?? "").trim().slice(0, 100),
    inline: el.getAttribute("style"),
    computed: getComputedStyle(el).textAlign,
    parentComputed: el.parentElement ? getComputedStyle(el.parentElement).textAlign : null,
  });
  return {
    pWithStrong: withStrong.slice(0, 10).map(report),
    strongs: strongs.slice(0, 10).map(s => ({ ...report(s), parentTag: s.parentElement?.tagName, parentInline: s.parentElement?.getAttribute("style") })),
    firstTablePrev: (() => {
      const t = document.querySelector("table");
      let el = t?.previousElementSibling;
      return el ? report(el) : null;
    })(),
  };
});
console.log(JSON.stringify(info, null, 2).slice(0, 6000));
fs.writeFileSync("/tmp/opencode/title-center/preview-dom.json", JSON.stringify(info, null, 2));
await browser.close();
