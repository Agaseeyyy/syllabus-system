import { chromium } from "playwright";
import fs from "fs";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
const page = await context.newPage();
await page.goto("http://localhost:3000/login", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1200);
await page.getByRole("button", { name: /Instructor/i }).first().click();
await page.waitForURL(/dashboard/, { timeout: 30000 });
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwndkqd80001x5sed52z5jsp?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(3500);
const review = page.getByText(/Review\s*\d+/).first();
await review.waitFor({ state: "visible", timeout: 25000 });
await review.click();
await page.waitForTimeout(800);
const rs = page.getByRole("button", { name: /Review sections/i }).first();
if (await rs.count()) { await rs.click(); await page.waitForTimeout(1500); }

// Navigate to references section through the left sidebar (no accept/reject).
const target = page.getByText("VI. SUGGESTED ADDITIONAL REFERENCES", { exact: true }).first();
console.log("sidebar target count:", await target.count());
await target.click();
await page.waitForTimeout(2500);
console.log("url:", page.url());
const body = await page.locator("body").innerText();
console.log("=== BODY (first 9000) ===");
console.log(body.slice(0, 9000));
console.log("=== markers ===");
for (const m of ["Bhardwaj", "Sharma", "3G E", "biblionumber", "Books", "Accept section", "Reject section"]) console.log(m, "->", body.includes(m));

const domInfo = await page.evaluate(() => {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    if (/Bhardwaj|biblionumber=11288/i.test(n.nodeValue || "")) {
      let el = n.parentElement; const chain = [];
      for (let i = 0; i < 7 && el; i++, el = el.parentElement) chain.push({ tag: el.tagName, cls: (el.className||"").toString().slice(0,200), html: el.outerHTML.slice(0, 3200) });
      out.push({ text: (n.nodeValue||"").slice(0,400), chain });
    }
  }
  return out;
});
console.log("=== marker DOM hits:", domInfo.length, "===");
for (const hit of domInfo.slice(0,2)) {
  console.log("TEXT:", JSON.stringify(hit.text));
  for (const c of hit.chain) console.log("  <"+c.tag+" class="+c.cls+">", c.html.slice(0, 2600));
}
await page.screenshot({ path: "/tmp/opencode/books-fmt/refs-preview.png", fullPage: true });
if (domInfo.length) {
  try { await page.getByText("Bhardwaj", { exact: false }).first().screenshot({ path: "/tmp/opencode/books-fmt/refs-preview-element.png", timeout: 5000 }); } catch(e) { console.log("element shot skipped"); }
}
await browser.close();
