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
const posts = [];
page.on("request", (req) => {
  if (req.method() === "POST") posts.push({ url: req.url(), body: (req.postData() ?? "").slice(0, 600) });
});
page.on("response", async (res) => {
  if (res.request().method() === "POST") {
    const hit = posts.find((p) => p.url === res.url() && p.status === undefined);
    if (hit) {
      hit.status = res.status();
      try { hit.response = (await res.text()).slice(0, 1200); } catch { /* ignore */ }
    }
  }
});
await page.goto(`http://localhost:3001/instructors/syllabi-list/${CLONE}?mode=edit`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);
await page.getByRole("button", { name: "SAM" }).first().click();
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Accept all \(1\)/ }).click();
await page.waitForTimeout(4000);
const text = await page.locator("body").innerText();
writeFileSync(`${OUT}/v3-accept-debug-text.txt`, text);
console.log("=== error-ish text ===");
console.log(text.split("\n").filter((l) => /error|refus|conflict|fail|could not|applied|toast/i.test(l)).join("\n"));
console.log("=== POSTs after accept ===");
console.log(JSON.stringify(posts.slice(-6), null, 2).slice(0, 4000));
await page.screenshot({ path: `${OUT}/v3-accept-debug.png` });
await browser.close();
