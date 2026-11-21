import { chromium } from "playwright";
import fs from "fs";
const jar = fs.readFileSync("/tmp/opencode/books-fmt/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(p => { const i = p.indexOf("="); return { name: p.slice(0,i).trim(), value: p.slice(i+1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwndkqd80001x5sed52z5jsp?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });

// Wait for the AI review affordance to appear.
const reviewText = page.getByText(/Review\s*\d+/).first();
try { await reviewText.waitFor({ state: "visible", timeout: 25000 }); } catch (e) { console.log("review wait failed:", e.message.slice(0,200)); }
console.log("review text:", await reviewText.count() ? await reviewText.innerText() : "NONE");
const btn = reviewText.locator("xpath=ancestor::button[1]");
console.log("ancestor button count:", await btn.count());
if (await btn.count()) {
  console.log("clicking review button (navigation only)");
  await btn.first().click();
  await page.waitForTimeout(3000);
}
console.log("url:", page.url());

const body = await page.locator("body").innerText();
console.log("=== BODY has markers ===");
for (const m of ["Bhardwaj", "Sharma", "3G E", "Books", "biblionumber"]) console.log(m, "->", body.includes(m));

const domInfo = await page.evaluate(() => {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    if (/Bhardwaj|biblionumber=11288/i.test(n.nodeValue || "")) {
      let el = n.parentElement;
      let chain = [];
      for (let i = 0; i < 5 && el; i++, el = el.parentElement) chain.push({ tag: el.tagName, cls: (el.className||"").toString().slice(0,180), html: el.outerHTML.slice(0, 2500) });
      out.push({ text: (n.nodeValue||"").slice(0,300), chain });
    }
  }
  return out;
});
console.log("=== marker DOM hits:", domInfo.length, "===");
for (const hit of domInfo.slice(0,2)) {
  console.log("TEXT:", JSON.stringify(hit.text));
  for (const c of hit.chain) console.log("  <"+c.tag+" class="+c.cls+"> HTML:", c.html.slice(0, 2200));
}
await page.screenshot({ path: "/tmp/opencode/books-fmt/review-evidence-full.png", fullPage: true });
if (domInfo.length) {
  const el = page.locator("text=Bhardwaj").first();
  try { await el.screenshot({ path: "/tmp/opencode/books-fmt/review-evidence-element.png", timeout: 5000 }); } catch(e) { console.log("element screenshot skipped:", e.message.slice(0,160)); }
}
await browser.close();
