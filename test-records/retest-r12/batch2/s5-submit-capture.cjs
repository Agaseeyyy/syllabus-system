const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s5-submit-capture.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies = jar.split(";").map(s=>{const i=s.indexOf("=");return {name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const posts = [];
page.on("request", r => {
  if (r.method()==="POST") {
    const pd = r.postData()||"";
    if (pd.includes("cmu1j0cma018b9g8k0cl0vf4b") || pd.includes("selectedBookIds") || pd.includes("generat")) {
      posts.push({url:r.url().slice(0,120), len:pd.length, body:pd.slice(0,4000)});
      log("POST len="+pd.length+" url="+r.url().slice(0,90));
    }
  }
});
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
try{ await page.waitForFunction(()=>!document.body.innerText.includes("Rendering"),{timeout:20000}); }catch{}
await page.waitForTimeout(2500);
await page.locator("button:has-text('SAM')").first().click().catch(()=>{});
await page.waitForTimeout(1500);
await page.getByRole("tab",{name:/Books/i}).first().click().catch(()=>{});
await page.waitForTimeout(800);
const si = page.getByPlaceholder(/Search by title, author, or topic/i).first();
await si.fill("cisco");
const sb = page.getByRole("button",{name:/^Search$/i}).first();
if(await sb.isVisible().catch(()=>false)) await sb.click(); else await si.press("Enter");
await page.waitForTimeout(5000);
const ids = await page.locator("[data-book-id]").evaluateAll(els=>els.map(e=>e.getAttribute("data-book-id")));
log("results: "+ids.length+" distinct: "+new Set(ids).size);
// Pick a SPECIFIC nth card (e.g. 3rd) to prove exact-ID submission
const cards = page.locator("[data-book-id]");
const targetIdx = 2; // 3rd card
const targetCard = cards.nth(targetIdx);
const targetId = await targetCard.getAttribute("data-book-id");
const cb = targetCard.getByRole("checkbox").first();
await cb.click();
log("selected card #"+targetIdx+" id="+targetId);
await page.waitForTimeout(500);
// Click "Add source" to add to targets
const addSrc = page.getByRole("button",{name:/Add source/i}).first();
if(await addSrc.isVisible().catch(()=>false)){ await addSrc.click(); log("clicked Add source"); await page.waitForTimeout(1000); }
// Now open Assist tab, find a "quick request" that triggers generation using selected books.
const assistTab = page.getByRole("tab",{name:/Assist/i}).first();
if(await assistTab.isVisible().catch(()=>false)){ await assistTab.click(); await page.waitForTimeout(1000); }
await page.screenshot({path:`${OUT}/s5-submit-assist.png`});
// Look for a generate button or instruction input to trigger the run
const genBtn = page.getByRole("button",{name:/Generate|Send|Run|Ask/i}).first();
const genVis = await genBtn.isVisible().catch(()=>false);
log("gen button visible="+genVis);
if(genVis){
  // Try typing an instruction
  const instr = page.getByPlaceholder(/instruction|ask|request|message/i).first();
  if(await instr.isVisible().catch(()=>false)){ await instr.fill("Add the selected books to Weeks 5-6 of the Learning Plan."); }
  await genBtn.click();
  log("clicked generate; waiting for capture");
  await page.waitForTimeout(12000);
}
log("captured posts: "+posts.length);
for(const p of posts){
  // Extract selectedBookIds-like array from body
  const m = p.body.match(/selectedBookIds[^\]]*\]/);
  log("  POST "+p.url+" selectedBookIds-match="+(m?m[0].slice(0,200):"none")+" targetId="+targetId+" present="+p.body.includes(targetId));
}
fs.writeFileSync(`${OUT}/s5-submit-capture.json`,JSON.stringify({targetId,posts},null,2));
await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
