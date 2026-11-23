import { chromium } from "playwright";
import fs from "node:fs";
const jar = fs.readFileSync("/tmp/opencode/dlo-ordered-list/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map((pair) => { const i = pair.indexOf("="); return { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), url: "http://localhost:3000" }; });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1400 } });
await context.addCookies(cookies);
const page = await context.newPage();
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwth3td80000c9see8ual83z?mode=edit", { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(5000);
await page.getByRole("button", { name: "SAM" }).first().click();
await page.waitForTimeout(4000);
const info = await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find(b => /Accept all/i.test(b.textContent||""));
  const panel = btn?.closest("aside,section,div[class*=panel],div[class*=copilot]");
  return {
    acceptAll: btn?.outerHTML?.slice(0,600),
    panelText: panel?.innerText?.slice(0,6000),
    panelHtml: panel?.outerHTML?.slice(0,1500),
    olCount: document.querySelectorAll("ol").length,
    dloMentions: (document.body.innerText.match(/Desired Learning Outcomes/g)||[]).length,
  };
});
console.log(JSON.stringify(info,null,2));
console.log("BODY TAIL", (await page.locator("body").innerText()).slice(-6000));
await page.screenshot({ path: "/tmp/opencode/dlo-ordered-list/copilot-proposal.png", fullPage: false });
await browser.close();
