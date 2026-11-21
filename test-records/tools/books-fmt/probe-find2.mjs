import { chromium } from "playwright";
import fs from "fs";
const jar = fs.readFileSync("/tmp/opencode/books-fmt/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(p => { const i = p.indexOf("="); return { name: p.slice(0,i).trim(), value: p.slice(i+1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwndkqd80001x5sed52z5jsp?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(4000);
const info = await page.evaluate(() => {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const t = (n.nodeValue || "").trim();
    if (/Review|SUGGESTED ADDITIONAL REFERENCES|biblionumber|Bhardwaj/i.test(t)) {
      out.push({ text: t.slice(0, 200), parent: n.parentElement?.outerHTML?.slice(0, 900), ancestor: n.parentElement?.parentElement?.outerHTML?.slice(0, 1600) });
    }
  }
  return out;
});
console.log("matches:", info.length);
for (const m of info.slice(0, 25)) console.log("TEXT:", JSON.stringify(m.text), "\nPARENT:", m.parent, "\nANCESTOR:", m.ancestor, "\n---");
await browser.close();
