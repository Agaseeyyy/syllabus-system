import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await context.newPage();

page.on("console", (m) => {
  if (m.type() === "error") console.log("[console.error]", m.text().slice(0, 300));
});

await page.goto("http://localhost:3000/login", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
console.log("=== LOGIN TEXT ===");
console.log((await page.locator("body").innerText()).slice(0, 1200));

const btn = page.getByRole("button", { name: /Instructor/i }).first();
console.log("Instructor button count:", await page.getByRole("button", { name: /Instructor/i }).count());
await btn.click();
await page.waitForTimeout(5000);
console.log("after click url:", page.url());
console.log("=== POST-LOGIN TEXT ===");
console.log((await page.locator("body").innerText()).slice(0, 1500));

const cookies = await context.cookies();
writeFileSync(`${ROOT}/test-records/topic-sdg-warning/cookies.txt`, cookies.map(c => `${c.name}=${encodeURIComponent(c.value)}`).join("; ") + "\n");
writeFileSync(`${ROOT}/test-records/topic-sdg-warning/cookies.json`, JSON.stringify(cookies, null, 2));
console.log("cookies names:", cookies.map(c => c.name).join(","));
await browser.close();
