import { chromium } from "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright/index.mjs";
import fs from "fs";

const OUT = "/tmp/opencode/weekgap-parallel";
let browser;
try {
  browser = await chromium.launch({ headless: true });
} catch (e) {
  browser = await chromium.launch({ headless: true, executablePath: "/usr/bin/brave-browser" });
}
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await context.newPage();
await page.goto("http://localhost:3000/login", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await page.getByRole("button", { name: /Instructor/i }).first().click();
await page.waitForURL(/dashboard/, { timeout: 30000 });
const cookies = await context.cookies(["http://localhost:3000", "http://localhost:5000"]);
const jar = cookies.map(c => `${c.name}=${c.value}`).join("; ");
fs.writeFileSync(`${OUT}/cookies.txt`, jar);
console.log("cookies refreshed:", cookies.map(c => c.name).join(", "));
await browser.close();
