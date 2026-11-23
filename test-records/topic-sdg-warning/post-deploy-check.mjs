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
const openPanel = async () => {
  await page.getByRole("button", { name: "SAM" }).first().click();
  await page.waitForTimeout(800);
};
await page.goto(`http://localhost:3000/instructors/syllabi-list/${CLONE}?mode=edit&v=v3000check`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);
await openPanel();
const before = await page.getByText("No topic SDGs mapped").count();
console.log("card before dismiss:", before);
await page.screenshot({ path: `${OUT}/v4-before-dismiss.png` });

const dismiss = page.getByRole("button", { name: "Dismiss No topic SDGs mapped warning" });
console.log("dismiss button count:", await dismiss.count());
await dismiss.click();
await page.waitForTimeout(700);
const hidden = await page.getByText("No topic SDGs mapped").count();
console.log("card after dismiss:", hidden);
await page.screenshot({ path: `${OUT}/v4-after-dismiss.png` });

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);
await openPanel();
const afterReload = await page.getByText("No topic SDGs mapped").count();
console.log("card after reload/remount:", afterReload);
await page.screenshot({ path: `${OUT}/v4-after-reload.png` });
writeFileSync(`${OUT}/v4-result.json`, JSON.stringify({ before, hidden, afterReload,
  note: "dismissedWarnings is component-local state in ai-copilot-panel.tsx; a reload remounts it, so the card reappears." }, null, 2));
await browser.close();
