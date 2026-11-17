const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s5-search-v2.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies = jar.split(";").map(s=>{const i=s.indexOf("=");return {name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const allReqs = [];
page.on("request", r => {
  if (r.method()==="POST") {
    const pd = r.postData()||"";
    if (/book|search|lookup/i.test(pd) || /book-lookup|search/i.test(r.url())) {
      allReqs.push({url:r.url().slice(0,200), body: pd.slice(0,400)});
      log("POST "+r.url().slice(0,120)+" body: "+pd.slice(0,200));
    }
  }
});
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
try{ await page.waitForFunction(()=>!document.body.innerText.includes("Rendering"),{timeout:20000}); }catch{log("hydrate timeout");}
await page.waitForTimeout(2500);
await page.locator("button:has-text('SAM')").first().click().catch(()=>{});
await page.waitForTimeout(1500);
await page.getByRole("button",{name:/Review 1|Review sections/i}).first().click().catch(()=>{});
await page.waitForTimeout(1000);
// Add source -> Books tab
await page.getByRole("button",{name:/Add source/i}).first().click().catch(()=>{});
await page.waitForTimeout(1000);
await page.getByRole("tab",{name:/Books/i}).first().click().catch(()=>{});
await page.waitForTimeout(1000);
const searchInput = page.getByPlaceholder(/search/i).first();
log("search visible="+await searchInput.isVisible().catch(()=>false));
const result = {};
if(await searchInput.isVisible().catch(()=>false)){
  // Type with delay to trigger debounce
  await searchInput.click();
  await searchInput.type("xqzxqzxqz_nonsense_99887", {delay: 40});
  await page.waitForTimeout(4000);
  const n = await page.locator("[data-book-id]").count().catch(()=>0);
  result.nonsenseCards = n; result.nonsenseZero = n===0;
  log("nonsense cards="+n);
  await page.screenshot({path:`${OUT}/s5-search-v2-nonsense.png`});
  // Clear and type cisco
  await searchInput.fill("");
  await searchInput.type("cisco", {delay: 60});
  await page.waitForTimeout(5000);
  const ids = await page.locator("[data-book-id]").evaluateAll(els=>els.map(el=>el.getAttribute("data-book-id"))).catch(()=>[]);
  const distinct = [...new Set(ids.filter(Boolean))];
  result.ciscoCards = ids.length; result.ciscoDistinct = distinct.length; result.ciscoIds = distinct.slice(0,10);
  log("cisco cards="+ids.length+" distinct="+distinct.length+" ids="+JSON.stringify(distinct.slice(0,8)));
  await page.screenshot({path:`${OUT}/s5-search-v2-cisco.png`});
  if(distinct.length>0){
    const first = page.locator("[data-book-id]").first();
    const fid = await first.getAttribute("data-book-id");
    const cb = first.getByRole("checkbox").first();
    if(await cb.isVisible().catch(()=>false)){ await cb.click(); log("selected "+fid); }
    await page.waitForTimeout(800);
    // After selecting, trigger a generation to capture selectedBookIds? That's S2-like. Just record selection state.
    const checkedBoxes = await page.locator("[data-book-id] input[type=checkbox]:checked").count().catch(()=>0);
    result.selectedCount = checkedBoxes;
    log("checked boxes="+checkedBoxes);
    await page.screenshot({path:`${OUT}/s5-search-v2-selected.png`});
  }
}
result.requests = allReqs;
fs.writeFileSync(`${OUT}/s5-search-v2-result.json`,JSON.stringify(result,null,2));
await browser.close();
})().catch(e=>{console.error(e);fs.appendFileSync(`${OUT}/s5-search-v2.log`,"FATAL "+e.message+"\n");process.exit(1);});
