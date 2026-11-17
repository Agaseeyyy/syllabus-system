import fs from "fs";
import { createRequire } from "module";
const require = createRequire("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/package.json");
const { chromium } = require("playwright");
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await context.newPage();
await page.goto("http://localhost:3000/login", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await page.getByRole("button", { name: /Instructor/i }).first().click();
await page.waitForURL(/dashboard/, { timeout: 30000 });
await page.waitForTimeout(4000);
const cookies = await context.cookies(["http://localhost:3000", "http://localhost:5000"]);
const jar = cookies.map(c => `${c.name}=${c.value}`).join("; ");
fs.writeFileSync("/tmp/opencode/retest-r12/cookies.txt", jar);
for (let i = 0; i < 6; i += 1) {
  const res = await fetch("http://127.0.0.1:5000/api/v1/syllabus", { headers: { Cookie: jar } });
  console.log(`t+${(i + 1) * 20}s /api/v1/syllabus -> ${res.status}`);
  await new Promise(r => setTimeout(r, 20000));
}
await browser.close();
