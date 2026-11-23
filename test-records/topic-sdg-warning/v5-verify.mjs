import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/topic-sdg-warning`;
const cookies = JSON.parse(readFileSync(`${OUT}/cookies.json`, "utf8"));
const CLONE = "cmws3nac900033wse4p5q2yqk";
const API = "http://localhost:5000/api/v1";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await context.addCookies(cookies);
const page = await context.newPage();

// Synthetic fully-mapped state on the DISPOSABLE clone: no other draft is 100% mapped.
const before = await (await context.request.get(`${API}/syllabus/${CLONE}`)).json();
const contents = structuredClone(before.contents);
for (const row of contents.learning_plan ?? []) row._sdgIds = '["SDG4"]';
const patched = await context.request.patch(`${API}/syllabus/${CLONE}`, {
  data: { contents, standardsRevision: before.standardsRevision, expectedUpdatedAt: before.updatedAt },
});
console.log("patch mapped state:", patched.status());
writeFileSync(`${OUT}/v5-patched-state.json`, JSON.stringify({
  status: patched.status(),
  rows: (await (await context.request.get(`${API}/syllabus/${CLONE}`)).json()).contents.learning_plan.map(r => r._sdgIds),
}, null, 2));

await page.goto(`http://localhost:3001/instructors/syllabi-list/${CLONE}?mode=edit&v=v5mapped`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(6000);
await page.getByRole("button", { name: "SAM" }).first().click();
await page.waitForTimeout(1000);
const text = await page.locator("body").innerText();
const panel = text.slice(text.indexOf("SAM\n✕"));
writeFileSync(`${OUT}/v5-panel-text.txt`, panel);
console.log("=== PANEL ===");
console.log(panel.slice(0, 650));
console.log("all-unmapped card:", await page.getByText("No topic SDGs mapped").count());
console.log("incomplete card:", await page.getByText("Topic SDGs are incomplete").count());
console.log("Map SDGs button:", await page.getByRole("button", { name: "Map SDGs" }).count());
await page.screenshot({ path: `${OUT}/v5-mapped-no-card.png` });
await browser.close();
