import { chromium } from "playwright";
import fs from "node:fs";
const jar = fs.readFileSync("/tmp/opencode/books-fix/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
const URL = "http://localhost:3000/instructors/syllabi-list/cmwndkqd80001x5sed52z5jsp?mode=edit&section=sec-vars-vi-suggested-additional-references";
await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(7000);
const report = await page.evaluate(() => ({
  url: location.href,
  buttons: [...document.querySelectorAll("button")].filter(b => b.offsetParent !== null).map(b => b.textContent.trim()).filter(Boolean).slice(0, 50),
  uls: [...document.querySelectorAll("ul")].map(ul => ({ attrs: [...ul.attributes].map(a => a.name + "=" + a.value).join("|"), li: ul.querySelectorAll("li").length, text: (ul.textContent ?? "").slice(0, 120) })).slice(0, 20),
  booksTextNodes: [...document.querySelectorAll("*")].filter(el => el.children.length === 0 && /Bhardwaj|Sharma|3G E/.test(el.textContent ?? "")).map(el => el.tagName + ":" + el.textContent.trim().slice(0, 140)).slice(0, 20),
  hasBooksStrong: [...document.querySelectorAll("strong")].filter(s => /^Books$/i.test(s.textContent.trim())).length,
  suggestionWords: /Suggested/i.test(document.body.innerText),
  bodyHead: document.body.innerText.slice(0, 1800),
}));
fs.writeFileSync("/tmp/opencode/books-fix/test-records/books-fix/preview-section.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify({ url: report.url, buttons: report.buttons, uls: report.uls, booksTextNodes: report.booksTextNodes, hasBooksStrong: report.hasBooksStrong, suggestionWords: report.suggestionWords }, null, 2));
await page.screenshot({ path: "/tmp/opencode/books-fix/test-records/books-fix/preview-section.png", fullPage: false });
await browser.close();
