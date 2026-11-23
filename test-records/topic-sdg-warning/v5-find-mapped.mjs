import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/topic-sdg-warning`;
const API = "http://localhost:5000/api/v1";
const browser = await chromium.launch({ headless: true });
// Fresh login in this context so the session cannot expire mid-scan.
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await context.newPage();
await page.goto("http://localhost:3001/login", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1200);
await page.getByRole("button", { name: /Instructor/i }).first().click();
await page.waitForTimeout(3500);
const cookies = await context.cookies();
writeFileSync(`${OUT}/cookies.json`, JSON.stringify(cookies, null, 2));
writeFileSync(`${OUT}/cookies.txt`, cookies.map(c => `${c.name}=${c.value}`).join("; ") + "\n");

const list = await (await context.request.get(`${API}/syllabus`)).json();
const found = [];
for (const s of list) {
  const res = await context.request.get(`${API}/syllabus/${s.id}`);
  if (!res.ok) { console.log(s.id, "HTTP", res.status()); continue; }
  const d = await res.json();
  const rows = d.contents?.learning_plan ?? [];
  const mapped = rows.filter(r => { try { return JSON.parse(r._sdgIds ?? "[]").length > 0; } catch { return false; } }).length;
  const footer = rows.filter(r => /data-sdg-focus/.test(r.content_area ?? "")).length;
  console.log(s.id, "rows", rows.length, "mapped", mapped, "footer", footer);
  if (rows.length > 1 && mapped + footer === rows.length) found.push(s.id);
}
writeFileSync(`${OUT}/v5-mapped-candidates.json`, JSON.stringify(found, null, 2));
console.log("FULLY MAPPED CANDIDATES:", JSON.stringify(found));
await browser.close();
