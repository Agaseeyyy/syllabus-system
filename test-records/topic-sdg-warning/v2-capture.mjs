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
const log = [];
page.on("request", (req) => log.push({ kind: "REQ", method: req.method(), url: req.url(), body: req.method() === "POST" ? (req.postData() ?? "").slice(0, 2000) : undefined }));
page.on("response", (res) => {
  const req = res.request();
  if (req.method() === "POST" || /ai|generate|job/i.test(res.url()))
    log.push({ kind: "RES", status: res.status(), url: res.url() });
});
await page.goto(`http://localhost:3001/instructors/syllabi-list/${CLONE}?mode=edit`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);
await page.getByRole("button", { name: "SAM" }).first().click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "Map SDGs" }).click();
await page.waitForTimeout(2500);
writeFileSync(`${OUT}/v2-network-log.json`, JSON.stringify(log, null, 2));
console.log(log.filter(e => e.kind === "POST" || /ai|generate|job/i.test(e.url)).map(e => `${e.kind} ${e.method ?? ""} ${e.status ?? ""} ${e.url}`).join("\n"));
const post = log.find(e => e.kind === "REQ" && e.method === "POST" && /ai|generate/i.test(e.url));
if (post) console.log("POST BODY:", post.body);
await browser.close();
