const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s5-submit-v2.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies = jar.split(";").map(s=>{const i=s.indexOf("=");return {name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const posts = [];
page.on("request", r => { if (r.method()==="POST") posts.push({url:r.url().slice(0,120), body:(r.postData()||"").slice(0,5000)}); });
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
try{ await page.waitForFunction(()=>!document.body.innerText.includes("Rendering"),{timeout:20000}); }catch{}
await page.waitForTimeout(2500);
await page.locator("button:has-text('SAM')").first().click().catch(()=>{});
await page.waitForTimeout(1200);
await page.getByRole("tab",{name:/Books/i}).first().click().catch(()=>{});
await page.waitForTimeout(800);
const si = page.getByPlaceholder(/Search by title, author, or topic/i).first();
await si.fill("cisco");
const sb = page.getByRole("button",{name:/^Search$/i}).first();
await sb.click(); await page.waitForTimeout(5000);
const cards = page.locator("[data-book-id]");
const targetCard = cards.nth(3);
const targetId = await targetCard.getAttribute("data-book-id");
await targetCard.getByRole("checkbox").first().click();
log("selected id="+targetId);
const addSrc = page.getByRole("button",{name:/Add source/i}).first();
await addSrc.click(); await page.waitForTimeout(800);
// Now switch to Assist and use the instruction composer.
await page.getByRole("tab",{name:/Assist/i}).first().click().catch(()=>{});
await page.waitForTimeout(800);
const composer = page.getByPlaceholder(/Describe a change|leave blank to generate/i).first();
const compVis = await composer.isVisible().catch(()=>false);
log("composer visible="+compVis);
if(compVis){
  await composer.fill("Add the selected books to Weeks 5-6 of the Learning Plan.");
  // send button: the paper-plane icon; find button near composer
  const sendBtn = page.locator("button[type='submit']").last();
  const sendVis = await sendBtn.isVisible().catch(()=>false);
  log("send visible="+sendVis);
  if(sendVis) await sendBtn.click(); else await composer.press("Enter");
  await page.waitForTimeout(10000);
}
log("total posts="+posts.length);
for(const p of posts){
  if(p.body.includes(targetId)||p.body.includes("selectedBookIds")||p.body.includes("generate")){
    const m=p.body.match(new RegExp('.{0,60}selectedBookIds.{0,300}','s'));
    log("MATCH POST url="+p.url+" targetPresent="+p.body.includes(targetId)+" snippet="+(m?m[0].replace(/\n/g,' ').slice(0,400):"no selectedBookIds key"));
  }
}
fs.writeFileSync(`${OUT}/s5-submit-v2-result.json`,JSON.stringify({targetId,posts},null,2));
await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
