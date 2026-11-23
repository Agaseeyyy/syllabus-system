import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/topic-sdg-warning`;
const cookies = JSON.parse(readFileSync(`${OUT}/cookies.json`, "utf8"));
const CLONE = "cmws3nac900033wse4p5q2yqk";
const API = "http://localhost:5000/api/v1";

const before = JSON.parse(readFileSync(`${OUT}/clone-before.json`, "utf8"));
const beforeRows = before.contents.learning_plan;

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto(`http://localhost:3001/instructors/syllabi-list/${CLONE}?mode=edit`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);
await page.getByRole("button", { name: "SAM" }).first().click();
await page.waitForTimeout(800);
console.log("card before apply:", await page.getByText("No topic SDGs mapped").count());

await page.getByRole("button", { name: /Accept all \(1\)/ }).click();
await page.waitForTimeout(2500);
console.log("after accept, suggestion ready:", await page.getByText("1 section suggestion ready").count());
await page.screenshot({ path: `${OUT}/v3-accepted.png` });

await page.getByRole("button", { name: "Save Draft" }).first().click();
await page.waitForTimeout(2500);
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);
await page.getByRole("button", { name: "SAM" }).first().click();
await page.waitForTimeout(1000);
const text = await page.locator("body").innerText();
console.log("card after reload:", await page.getByText("No topic SDGs mapped").count());
console.log("incomplete after reload:", await page.getByText("Topic SDGs are incomplete").count());
writeFileSync(`${OUT}/v3-after-text.txt`, text);
await page.screenshot({ path: `${OUT}/v3-after.png` });

const res = await context.request.get(`${API}/syllabus/${CLONE}`);
const after = await res.json();
writeFileSync(`${OUT}/clone-after.json`, JSON.stringify(after, null, 2));
const afterRows = after.contents?.learning_plan ?? [];
const comparison = afterRows.map((row, i) => ({
  row: i,
  topicByteIdentical: row.content_area === beforeRows[i]?.content_area,
  sdgIdsBefore: beforeRows[i]?._sdgIds ?? null,
  sdgIdsAfter: row._sdgIds ?? null,
  updatedAt: after.updatedAt,
}));
writeFileSync(`${OUT}/v3-comparison.json`, JSON.stringify(comparison, null, 2));
console.log("comparison:", JSON.stringify(comparison, null, 1));
console.log("topic rewrites:", comparison.filter((c) => !c.topicByteIdentical).length);
await browser.close();
