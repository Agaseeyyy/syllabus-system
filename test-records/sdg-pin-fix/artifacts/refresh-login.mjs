import { chromium } from "playwright";
import fs from "node:fs";

const OUT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/test-records/sdg-pin-fix/artifacts/cookies.txt";
const browser = await chromium.launch({ headless: true, executablePath: "/usr/bin/brave-origin" });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await context.newPage();
await page.goto("http://localhost:3000/login", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await page.getByRole("button", { name: /Instructor/i }).first().click();
await page.waitForURL(/dashboard/, { timeout: 30000 });
const cookies = await context.cookies(["http://localhost:3000", "http://localhost:5000"]);
const jar = cookies.map(c => `${c.name}=${c.value}`).join("; ");
fs.writeFileSync(OUT, jar);
console.log("cookies refreshed:", cookies.map(c => c.name).join(", "));
await browser.close();
