const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s2s5-combined.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies = jar.split(";").map(s=>{const i=s.indexOf("=");return {name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const generatePosts = [];
const searchPosts = [];
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
page.on("request", r => {
  if(r.method()==="POST" && r.url().includes("generate-syllabus")) generatePosts.push({url:r.url(),body:(r.postData()||"").slice(0,2000)});
  if(r.method()==="POST" && r.url().includes("book-lookup/search")) searchPosts.push({body:(r.postData()||"").slice(0,500)});
});
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
// Wait for "Rendering..." to go away (client fully hydrated)
try{ await page.waitForFunction(()=>!document.body.innerText.includes("Rendering"),{timeout:25000}); log("hydrated"); }
catch{ log("hydration timeout — continuing"); }
await page.waitForTimeout(2000);
// Click "SAM" button to open AI copilot panel.
const samBtn = page.locator("button:has-text('SAM'), [aria-label='SAM'], [data-testid='sam-button']").first();
const samVis = await samBtn.isVisible().catch(()=>false);
log("SAM button visible="+samVis);
if(samVis){ await samBtn.click(); await page.waitForTimeout(2000); log("clicked SAM"); }
await page.screenshot({path:`${OUT}/s2s5-after-sam.png`});
let bodyText = await page.locator("body").innerText().catch(()=>"");
log("after SAM: contains 'Move to'="+/Move to Suggested Additional References/i.test(bodyText)+" 'Review'="+/Review \d/i.test(bodyText));
log("body tail: "+bodyText.slice(-600));
// Navigate to the Learning Plan section to trigger the AI panel.
const lpBtn = page.getByRole("button",{name:/LEARNING PLAN|Learning Plan/i}).first();
if(await lpBtn.isVisible().catch(()=>false)){ 
  await lpBtn.click(); 
  await page.waitForTimeout(3000); 
  log("clicked LEARNING PLAN"); 
}
await page.screenshot({path:`${OUT}/s2s5-after-lp.png`});
bodyText = await page.locator("body").innerText().catch(()=>"");
log("after LP nav: Move-to="+/Move to Suggested/i.test(bodyText)+" Don't include="+/Don.t include/i.test(bodyText));
// Wait up to 10s for clarification card to appear.
for(let i=0;i<10;i++){
  const mv = await page.getByRole("button",{name:/Move to Suggested Additional References/i}).first().isVisible().catch(()=>false);
  if(mv){log("Move button found after "+i+" waits");break;}
  await page.waitForTimeout(1000);
}
await page.screenshot({path:`${OUT}/s2s5-sam-panel.png`});
bodyText = await page.locator("body").innerText().catch(()=>"");
const allBtns = await page.getByRole("button").allInnerTexts().catch(()=>[]);
log("buttons in panel: "+JSON.stringify(allBtns.filter(t=>t.trim().length>1&&t.trim().length<100).slice(0,60)));
// ============ S2: Move to Suggested Additional References ============
const moveBtn = page.getByRole("button",{name:/Move to Suggested Additional References/i}).first();
const excludeBtn = page.getByRole("button",{name:/Don.t include|Don't include/i}).first();
const s2MoveVis = await moveBtn.isVisible().catch(()=>false);
const s2ExcludeVis = await excludeBtn.isVisible().catch(()=>false);
log("S2 clarification card: move="+s2MoveVis+" exclude="+s2ExcludeVis);
let s2Result = {visible: s2MoveVis || s2ExcludeVis, moveVisible: s2MoveVis, excludeVisible: s2ExcludeVis};
const s2BeforePending = await fetch("http://127.0.0.1:5000/api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/pending",{headers:{Cookie:jar}}).then(r=>r.json()).then(j=>j.proposals.map(p=>p.proposalId)).catch(()=>[]);
if(s2MoveVis){
  await moveBtn.click();
  log("S2: clicked Move to Suggested Additional References");
  const dl = Date.now() + 90000;
  let newProp = null;
  while(Date.now() < dl){
    await page.waitForTimeout(5000);
    const pr = await fetch("http://127.0.0.1:5000/api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/pending",{headers:{Cookie:jar}}).then(r=>r.json()).catch(()=>({proposals:[]}));
    const cand = pr.proposals.find(p=>!s2BeforePending.includes(p.proposalId));
    if(cand){newProp=cand.proposalId; log("S2 follow-up proposal: "+cand.proposalId+" req="+cand.requestId); break;}
  }
  await page.screenshot({path:`${OUT}/s2-after-move-final.png`});
  const bodyAfter = await page.locator("body").innerText().catch(()=>"");
  s2Result.clarRereRender = /Move to Suggested Additional References/i.test(bodyAfter);
  s2Result.newProposalId = newProp;
  s2Result.generatePosts = generatePosts.slice(-3);
  if(newProp){
    const np = await fetch("http://127.0.0.1:5000/api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/pending",{headers:{Cookie:jar}}).then(r=>r.json()).then(j=>j.proposals.find(p=>p.proposalId===newProp)).catch(()=>null);
    log("S2 new proposal clarification: "+JSON.stringify(np?.clarification));
    s2Result.newPropClarification = np?.clarification;
    s2Result.requiresClarification = np?.requiresClarification;
  }
}
// ============ S5.1: Filipino UI rendering check ============
await page.screenshot({path:`${OUT}/fil-ui.png`});
bodyText = await page.locator("body").innerText().catch(()=>"");
const hasEncodingArtifacts = /Ã|â€|ufffd|\?{3,}/.test(bodyText);
const hasReviewerProse = /citationRequest|requestedCount|clarificationPrompt|bookIds.*\[/i.test(bodyText);
const hasMoveText = /Move to Suggested Additional References/i.test(bodyText);
const hasExcludeText = /Don.t include/i.test(bodyText);
log("S5.1: encoding="+!hasEncodingArtifacts+" noProse="+!hasReviewerProse+" hasMoveText="+hasMoveText+" hasExclude="+hasExcludeText);
// ============ S5.2: Search fail-closed ============
// Look for Books tab in the left sidebar
const booksTab = page.locator("[role='tab']:has-text('Books'), button:has-text('Books'), [data-tab='books']").first();
const booksTabV = await booksTab.isVisible().catch(()=>false);
log("S5.2 Books tab visible="+booksTabV);
if(booksTabV){ await booksTab.click(); await page.waitForTimeout(1500); }
const searchInput = page.getByPlaceholder(/search|book|title, author/i).first();
const si = await searchInput.isVisible().catch(()=>false);
log("S5.2 search input visible="+si);
let s5_2 = {searchAvailable: si, nonsenseZero: null, ambiguous: null};
if(si){
  await searchInput.fill("xqzxqzxqz_nonsense_99887766");
  await searchInput.press("Enter");
  await page.waitForTimeout(3000);
  const nonsenseCards = await page.locator("[data-book-id]").count().catch(()=>0);
  s5_2.nonsenseZero = nonsenseCards === 0;
  log("nonsense search cards="+nonsenseCards+" zero="+s5_2.nonsenseZero);
  await page.screenshot({path:`${OUT}/s5-nonsense.png`});
  await searchInput.fill("network");
  await searchInput.press("Enter");
  await page.waitForTimeout(4000);
  const netIds = await page.locator("[data-book-id]").evaluateAll(els=>els.map(el=>el.getAttribute("data-book-id"))).catch(()=>[]);
  const distinct = [...new Set(netIds.filter(Boolean))];
  s5_2.ambiguous = {count: netIds.length, distinctCount: distinct.length, sampleIds: distinct.slice(0,6)};
  log("'network' cards="+netIds.length+" distinct="+distinct.length+" ids="+JSON.stringify(distinct.slice(0,6)));
  await page.screenshot({path:`${OUT}/s5-ambiguous.png`});
}
fs.writeFileSync(`${OUT}/s2s5-result.json`,JSON.stringify({s2:s2Result,s5_1:{hasEncodingArtifacts,hasReviewerProse,hasMoveText,hasExcludeText},s5_2,generatePosts:generatePosts.slice(-5),searchPosts},null,2));
await browser.close();
})().catch(e=>{console.error(e);fs.appendFileSync(`${OUT}/s2s5-combined.log`,"FATAL: "+e.message+"\n");process.exit(1);});
