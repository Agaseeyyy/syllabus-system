import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
import { removeMarkedSdgAnnotation } from "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/shared/dist/index.js";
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
await page.waitForTimeout(1000);
const text = await page.locator("body").innerText();
const panel = text.slice(text.indexOf("SAM\n✕"));
writeFileSync(`${OUT}/v3-final-panel-text.txt`, panel);
console.log("=== PANEL ===");
console.log(panel.slice(0, 900));
console.log("all-unmapped card:", await page.getByText("No topic SDGs mapped").count());
console.log("incomplete card:", await page.getByText("Topic SDGs are incomplete").count());
await page.screenshot({ path: `${OUT}/v3-final.png` });

const res = await context.request.get(`${API}/syllabus/${CLONE}`);
const after = await res.json();
writeFileSync(`${OUT}/clone-final.json`, JSON.stringify(after, null, 2));
const afterRows = after.contents?.learning_plan ?? [];
const plain = (v) => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
const comparison = afterRows.map((row, i) => {
  const stripped = removeMarkedSdgAnnotation(String(row.content_area ?? ""));
  const beforeText = String(beforeRows[i]?.content_area ?? "");
  return {
    row: i,
    isCareText: /care\s*week/i.test(String(row.content_area ?? "")),
    topicHtmlByteIdenticalAfterFooterStrip: stripped === beforeText,
    topicPlainTextIdenticalAfterFooterStrip: plain(stripped) === plain(beforeText),
    sdgIds: row._sdgIds ?? null,
  };
});
writeFileSync(`${OUT}/v3-final-comparison.json`, JSON.stringify(comparison, null, 2));
console.log("=== COMPARISON ===");
console.log(JSON.stringify(comparison, null, 1));
console.log("topic rewrites after footer strip:", comparison.filter((c) => !c.topicTextByteIdenticalAfterFooterStrip).length);
await browser.close();
