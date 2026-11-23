import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/topic-sdg-warning`;
const cookies = JSON.parse(readFileSync(`${OUT}/cookies.json`, "utf8"));
const CLONE = "cmws3nac900033wse4p5q2yqk";

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await context.addCookies(cookies);
const page = await context.newPage();
page.on("console", (m) => {
  if (m.type() === "error") console.log("[console.error]", m.text().slice(0, 300));
});

await page.goto(`http://localhost:3001/instructors/syllabi-list/${CLONE}?mode=edit`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(6000);
const text = await page.locator("body").innerText();
console.log("URL:", page.url());
console.log("=== TAIL 2200 ===");
console.log(text.slice(-2200));
console.log("=== SAM-RELATED LOCATORS ===");
for (const name of ["No topic SDGs mapped", "Topic SDGs are incomplete", "Map SDGs", "Empty cells remain", "Assist", "SAM"]) {
  console.log(name, "text?", text.includes(name), "role button?", await page.getByRole("button", { name }).count());
}
await page.screenshot({ path: `${OUT}/v1-before.png`, fullPage: false });
console.log("screenshot v1-before.png");
await browser.close();
