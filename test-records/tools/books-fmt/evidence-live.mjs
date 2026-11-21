import { chromium } from "playwright";
import fs from "fs";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
const page = await context.newPage();

// Fresh login in the same context (avoids rotated-cookie staleness).
await page.goto("http://localhost:3000/login", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1200);
await page.getByRole("button", { name: /Instructor/i }).first().click();
await page.waitForURL(/dashboard/, { timeout: 30000 });
console.log("logged in");

await page.goto("http://localhost:3000/instructors/syllabi-list/cmwndkqd80001x5sed52z5jsp?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(3500);
const review = page.getByText(/Review\s*\d+/).first();
await review.waitFor({ state: "visible", timeout: 25000 });
console.log("review affordance:", await review.innerText());
await review.click();
await page.waitForTimeout(1200);
const rs = page.getByRole("button", { name: /Review sections/i }).first();
console.log("Review sections count:", await rs.count());
if (await rs.count()) { await rs.click(); await page.waitForTimeout(2500); }
console.log("url:", page.url());
const body = await page.locator("body").innerText();
console.log("=== BODY (first 8000) ===");
console.log(body.slice(0, 8000));
console.log("=== markers ===");
for (const m of ["Bhardwaj", "Sharma", "3G E", "biblionumber", "SUGGESTED ADDITIONAL REFERENCES", "Books"]) console.log(m, "->", body.includes(m));

const domInfo = await page.evaluate(() => {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    if (/Bhardwaj|biblionumber=11288/i.test(n.nodeValue || "")) {
      let el = n.parentElement; const chain = [];
      for (let i = 0; i < 6 && el; i++, el = el.parentElement) chain.push({ tag: el.tagName, cls: (el.className||"").toString().slice(0,200), html: el.outerHTML.slice(0, 3000) });
      out.push({ text: (n.nodeValue||"").slice(0,300), chain });
    }
  }
  return out;
});
console.log("=== marker DOM hits:", domInfo.length, "===");
for (const hit of domInfo.slice(0,2)) {
  console.log("TEXT:", JSON.stringify(hit.text));
  for (const c of hit.chain) console.log("  <"+c.tag+" class="+c.cls+">", c.html.slice(0, 2400));
}
await page.screenshot({ path: "/tmp/opencode/books-fmt/review-sections-live.png", fullPage: true });
await context.storageState({ path: "/tmp/opencode/books-fmt/storage-state.json" });
await browser.close();
