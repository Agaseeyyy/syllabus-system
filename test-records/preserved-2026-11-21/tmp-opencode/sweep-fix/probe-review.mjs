import { chromium } from "playwright";
import fs from "node:fs";
const jar = fs.readFileSync("/tmp/opencode/sweep-fix/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const b = await chromium.launch({ headless: true });
const c = await b.newContext({ viewport: { width: 1600, height: 1200 } });
await c.addCookies(cookies);
const p = await c.newPage();
const snap = async (label) => {
  const info = await p.evaluate(() => ({
    url: location.href,
    buttons: [...document.querySelectorAll("button")].map(b => (b.textContent ?? "").trim().replace(/\s+/g, " ")).filter(t => /Review|Accept|Reject|Apply|Suggested|section/i.test(t)).slice(0, 25),
    hasSuggested: document.body.innerText.includes("Suggested"),
    hasAccept: document.body.innerText.includes("Accept field"),
    body: document.body.innerText.slice(0, 700),
  }));
  console.log("=== " + label + " ===");
  console.log(JSON.stringify(info, null, 1));
};
await p.goto("http://localhost:3000/instructors/syllabi-list/cmwhd5bsz0000nysekudhr3ec?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await p.waitForTimeout(7000);
await snap("after load");
const click = async (src) => {
  const ok = await p.evaluate((s) => {
    const rx = new RegExp(s, "i");
    const btn = [...document.querySelectorAll("button")].find(b => rx.test((b.textContent ?? "").trim()));
    if (!btn) return false;
    btn.click(); return true;
  }, src);
  console.log("CLICK", src, ok);
  await p.waitForTimeout(3000);
};
await click("^Review\\s*\\d+$");
await snap("after Review");
await click("^Review sections$");
await snap("after Review sections");
await b.close();
