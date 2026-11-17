const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s5-search-standalone.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies = jar.split(";").map(s=>{const i=s.indexOf("=");return {name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const searchReqs = [];
const generateReqs = [];
page.on("request", r => {
  if(r.method()==="POST" && r.url().includes("book-lookup/search")){
    const pd = r.postData()||"";
    searchReqs.push({body:pd});
    log("SEARCH req: "+pd.slice(0,300));
  }
  if(r.method()==="POST" && r.url().includes("generate-syllabus")){
    generateReqs.push(r.url());
  }
});
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
try{ await page.waitForFunction(()=>!document.body.innerText.includes("Rendering"),{timeout:20000}); }
catch{log("hydration timeout");}
await page.waitForTimeout(2000);
// Open SAM panel
const sam = page.locator("button:has-text('SAM')").first();
await sam.click().catch(e=>log("SAM click: "+e.message));
await page.waitForTimeout(2000);
// Navigate to Learning Plan section (which shows the Books/catalog tab)
const lpBtn = page.getByRole("button",{name:/V\. LEARNING PLAN|LEARNING PLAN/i}).first();
if(await lpBtn.isVisible().catch(()=>false)){ await lpBtn.click(); await page.waitForTimeout(2000); }
// Find Books tab
const allBtns = await page.getByRole("button").allInnerTexts().catch(()=>[]);
const allTabs = await page.getByRole("tab").allInnerTexts().catch(()=>[]);
log("tabs: "+JSON.stringify(allTabs));
log("buttons: "+JSON.stringify(allBtns.filter(t=>t.trim().length>0&&t.trim().length<60).slice(0,50)));
// Try to find "Add source" button (from earlier scan this was visible)
const addSource = page.getByRole("button",{name:/Add source/i}).first();
if(await addSource.isVisible().catch(()=>false)){ await addSource.click(); await page.waitForTimeout(1500); log("clicked Add source"); }
await page.screenshot({path:`${OUT}/s5-search-1.png`});
bodyText = await page.locator("body").innerText().catch(()=>"");
log("after Add source body tail: "+bodyText.slice(-400));
// Look for search input
let searchInput = page.getByPlaceholder(/search|book|title|author/i).first();
let si = await searchInput.isVisible().catch(()=>false);
log("search input visible="+si);
if(!si){
  // Try the "Books" label
  const booksBtn = page.getByRole("button",{name:/^Books$/i}).first();
  if(await booksBtn.isVisible().catch(()=>false)){ await booksBtn.click(); await page.waitForTimeout(1000); log("clicked Books btn"); }
  si = await searchInput.isVisible().catch(()=>false);
  log("search input visible after Books click="+si);
}
let result = {searchAvailable: si, nonsenseZero: null, ambiguous: null};
if(si){
  // Nonsense
  await searchInput.fill("xqzxqzxqz_nonsense_99"); await searchInput.press("Enter"); await page.waitForTimeout(3000);
  const n = await page.locator("[data-book-id]").count().catch(()=>0);
  result.nonsenseZero = n===0;
  log("nonsense cards="+n+" zero="+result.nonsenseZero);
  await page.screenshot({path:`${OUT}/s5-search-nonsense2.png`});
  // Ambiguous "cisco" (multiple books with cisco)
  await searchInput.fill("cisco"); await searchInput.press("Enter"); await page.waitForTimeout(4000);
  const ids = await page.locator("[data-book-id]").evaluateAll(els=>els.map(el=>el.getAttribute("data-book-id"))).catch(()=>[]);
  const distinct = [...new Set(ids.filter(Boolean))];
  log("cisco search: "+ids.length+" cards, "+distinct.length+" distinct: "+JSON.stringify(distinct.slice(0,8)));
  await page.screenshot({path:`${OUT}/s5-search-cisco.png`});
  // If cards found, select first one and observe
  if(distinct.length > 0){
    const first = page.locator("[data-book-id]").first();
    const fid = await first.getAttribute("data-book-id").catch(()=>null);
    const cb = first.getByRole("checkbox").first();
    if(await cb.isVisible().catch(()=>false)){ await cb.click(); await page.waitForTimeout(500); log("selected "+fid); }
  }
  result.ambiguous = {query:"cisco", count:ids.length, distinctCount:distinct.length, distinctIds:distinct};
} else {
  log("search not available after all attempts; body: "+bodyText.slice(-500));
}
result.searchRequests = searchReqs;
fs.writeFileSync(`${OUT}/s5-search-result.json`,JSON.stringify(result,null,2));
await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
