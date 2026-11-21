// NON-MUTATING: observe the copilot clarification card + §50 buttons, no clicks.
import { chromium } from "playwright";
import fs from "node:fs";
const [TAG, DRAFT] = process.argv.slice(2);
const jar = fs.readFileSync("/tmp/opencode/mode-sweep/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(pair => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto(`http://localhost:3000/instructors/syllabi-list/${DRAFT}?mode=edit`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(7000);
const r = await page.evaluate(() => {
  const group = document.querySelector('[role="group"][aria-label="Choose how to continue"]');
  return {
    url: location.href,
    chooseGroupPresent: !!group,
    buttons: group ? [...group.querySelectorAll("button")].map(b => b.textContent.trim()) : [],
    anyClarificationText: [...document.querySelectorAll("p,div,span")]
      .filter(el => el.children.length === 0 && /full.syllabus regeneration|course_outline-only|Choose either/i.test(el.textContent ?? ""))
      .map(el => el.textContent.trim()).slice(0, 10),
    sessionGeneration: (() => { try { return sessionStorage.getItem(`sam-generation:${location.pathname.split("/").pop()}`); } catch { return null; } })(),
  };
});
fs.writeFileSync(`/tmp/opencode/mode-sweep/${TAG}-clarification-ui.json`, JSON.stringify(r, null, 2));
await page.screenshot({ path: `/tmp/opencode/mode-sweep/${TAG}-clarification-ui.png` });
console.log(TAG, JSON.stringify(r, null, 2));
await browser.close();
