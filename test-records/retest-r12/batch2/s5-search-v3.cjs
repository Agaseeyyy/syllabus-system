const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s5-search-v3.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies = jar.split(";").map(s=>{const i=s.indexOf("=");return {name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
page.on("response", async r => {
  if (/book-lookup|search/i.test(r.url()) && r.request().method()==="POST") {
    log("SEARCH resp "+r.status()+" url="+r.url().slice(0,120));
    try{ const t=await r.text(); log("  body head: "+t.slice(0,200)); }catch{}
  }
});
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
try{ await page.waitForFunction(()=>!document.body.innerText.includes("Rendering"),{timeout:20000}); }catch{}
await page.waitForTimeout(2500);
await page.locator("button:has-text('SAM')").first().click().catch(()=>{});
await page.waitForTimeout(1500);
await page.getByRole("button",{name:/Add source/i}).first().click().catch(()=>{});
await page.waitForTimeout(800);
await page.getByRole("tab",{name:/Books/i}).first().click().catch(()=>{});
await page.waitForTimeout(800);
const searchInput = page.getByPlaceholder(/Search by title, author, or topic/i).first();
const si = await searchInput.isVisible().catch(()=>false);
log("search input visible="+si);
const result = {searchAvailable: si};
if(si){
  // Nonsense via Search button
  await searchInput.fill("xqzxqzxqz_nonsense_99887");
  const searchBtn = page.getByRole("button",{name:/^Search$/i}).first();
  const sbVis = await searchBtn.isVisible().catch(()=>false);
  log("search button visible="+sbVis);
  if(sbVis) await searchBtn.click();
  else await searchInput.press("Enter");
  await page.waitForTimeout(5000);
  let n = await page.locator("[data-book-id]").count().catch(()=>0);
  result.nonsenseCards = n; result.nonsenseZero = n===0;
  log("nonsense cards="+n);
  await page.screenshot({path:`${OUT}/s5-v3-nonsense.png`});
  // cisco
  await searchInput.fill("cisco");
  if(sbVis) await searchBtn.click(); else await searchInput.press("Enter");
  await page.waitForTimeout(6000);
  const ids = await page.locator("[data-book-id]").evaluateAll(els=>els.map(el=>el.getAttribute("data-book-id"))).catch(()=>[]);
  const distinct = [...new Set(ids.filter(Boolean))];
  result.ciscoCards = ids.length; result.ciscoDistinct = distinct.length; result.ciscoIds = distinct.slice(0,10);
  log("cisco cards="+ids.length+" distinct="+distinct.length+" ids="+JSON.stringify(distinct.slice(0,8)));
  await page.screenshot({path:`${OUT}/s5-v3-cisco.png`});
  if(distinct.length>0){
    const first = page.locator("[data-book-id]").first();
    const fid = await first.getAttribute("data-book-id");
    const cb = first.getByRole("checkbox").first();
    if(await cb.isVisible().catch(()=>false)){ await cb.click(); log("selected "+fid); result.selectedId=fid; }
    await page.waitForTimeout(1000);
    await page.screenshot({path:`${OUT}/s5-v3-selected.png`});
  }
}
fs.writeFileSync(`${OUT}/s5-search-v3-result.json`,JSON.stringify(result,null,2));
await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
