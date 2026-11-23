import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";

const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/topic-sdg-warning`;
const cookies = JSON.parse(readFileSync(`${OUT}/cookies.json`, "utf8"));
const CLONE = "cmws3nac900033wse4p5q2yqk";

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto(`http://localhost:3001/instructors/syllabi-list/${CLONE}?mode=edit`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);

const sam = page.getByRole("button", { name: "SAM" });
console.log("SAM buttons", await sam.count());
await sam.first().click();
await page.waitForTimeout(1500);
const text = await page.locator("body").innerText();
console.log("=== TAIL 1800 ===");
console.log(text.slice(-1800));
for (const name of ["No topic SDGs mapped", "Topic SDGs are incomplete", "Map SDGs", "Empty cells remain", "Add references", "Assist", "Books"]) {
  console.log(name, "| text?", text.includes(name), "| button?", await page.getByRole("button", { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).count());
}
await page.screenshot({ path: `${OUT}/v1-panel.png` });
writeFileSync(`${OUT}/v1-panel-text.txt`, text);
console.log("saved v1-panel.png + v1-panel-text.txt");
await browser.close();
