const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s2-move-v2.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies = jar.split(";").map(s=>{const i=s.indexOf("=");return {name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
// Log any generate-syllabus POSTs from the Next.js server action layer.
const submitPayloads = [];
// Intercept RSC action POST to capture the selected book IDs.
// The server action goes through Next.js /api route, so intercept the backend generate-syllabus endpoint directly.
page.on("request", async r => {
  if(r.url().includes("/api/v1/ai/generate-syllabus") && r.method()==="POST"){
    const pd = r.postData()||"";
    submitPayloads.push({url:r.url(),body:pd.slice(0,2000)});
    log("GENERATE POST captured url="+r.url()+" bodyLen="+pd.length);
  }
});
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
await page.waitForTimeout(3000);
// Click SAM (AI Copilot) button to open the AI panel.
const samBtn = page.getByRole("button",{name:/SAM|AI Copilot|Suggest|Generate/i}).first();
if(await samBtn.isVisible().catch(()=>false)){ await samBtn.click(); await page.waitForTimeout(1500); log("SAM panel opened"); }
else log("SAM button not found; trying label=SAM direct");
// Also try clicking the book/AI icon
const aiBtn = page.locator("[aria-label*='SAM'],[aria-label*='AI'],[data-testid*='sam'],[data-testid*='ai']").first();
if(await aiBtn.isVisible().catch(()=>false)){ await aiBtn.click(); await page.waitForTimeout(1500); }
await page.screenshot({path:`${OUT}/s2-v2-after-sam.png`});
log("after SAM click: "+await page.locator("body").innerText().then(t=>t.slice(-300)));
// Try to find review-related text or buttons
const allBtns = await page.getByRole("button").allInnerTexts().catch(()=>[]);
log("all buttons: "+JSON.stringify(allBtns.filter(t=>t.length<80).slice(0,40)));
// Look for "Review" type buttons
const reviewBtn = page.getByRole("button",{name:/Review|Pending|suggestion/i}).first();
if(await reviewBtn.isVisible().catch(()=>false)){ await reviewBtn.click(); await page.waitForTimeout(1500); log("review button clicked: "+await reviewBtn.innerText()); }
await page.waitForTimeout(1000);
await page.screenshot({path:`${OUT}/s2-v2-after-review.png`});
// Check clarification buttons
const btnMove = page.getByRole("button",{name:/Move to Suggested Additional References/i}).first();
const btnExclude = page.getByRole("button",{name:/Don.t include/i}).first();
log("clarification: move="+await btnMove.isVisible().catch(()=>false)+" exclude="+await btnExclude.isVisible().catch(()=>false));
const fullBody = await page.locator("body").innerText();
log("body contains 'data center'="+fullBody.includes("data center")+" 'Cisco'="+fullBody.includes("Cisco")+" 'unsupported'="+fullBody.includes("unsupported")+" 'Move to'="+/move to suggested/i.test(fullBody));
// If no clarification card visible, try scrolling / navigating to the references section
if(!await btnMove.isVisible().catch(()=>false)){
  // Navigate to Learning Plan section - press Next a few times
  for(let i=0;i<8;i++){
    const nextBtn=page.getByRole("button",{name:/^Next$/i}).first();
    if(await nextBtn.isVisible().catch(()=>false)) await nextBtn.click();
    await page.waitForTimeout(800);
    const bm=page.getByRole("button",{name:/Move to Suggested Additional References/i}).first();
    if(await bm.isVisible().catch(()=>false)){log("found move btn after "+i+" nexts"); break;}
  }
  await page.screenshot({path:`${OUT}/s2-v2-after-nexts.png`});
}
const moveBtnFinal = page.getByRole("button",{name:/Move to Suggested Additional References/i}).first();
const moveVisible = await moveBtnFinal.isVisible().catch(()=>false);
log("move btn final visible="+moveVisible);
if(moveVisible){
  const beforePendingIds = new Set((await fetch("http://127.0.0.1:5000/api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/pending",{headers:{Cookie:jar}}).then(r=>r.json()).then(j=>j.proposals.map(p=>p.proposalId))).filter(Boolean));
  log("before move, pending IDs: "+[...beforePendingIds].join(","));
  await moveBtnFinal.click();
  log("clicked Move to Suggested Additional References");
  // Wait for follow-up generation to complete (max 120s).
  const deadline2 = Date.now() + 120000;
  let newProposal = null;
  while(Date.now() < deadline2){
    await page.waitForTimeout(5000);
    try{
      const pj = await fetch("http://127.0.0.1:5000/api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/pending",{headers:{Cookie:jar}}).then(r=>r.json());
      const cand = (pj.proposals||[]).find(p=>!beforePendingIds.has(p.proposalId));
      if(cand){newProposal=cand; log("follow-up proposal detected: "+cand.proposalId+" requestId="+cand.requestId); break;}
      log("still waiting... pending count="+pj.proposals.length);
    }catch(e){log("poll error: "+e.message);}
  }
  log("submit payloads captured: "+JSON.stringify(submitPayloads));
  await page.screenshot({path:`${OUT}/s2-v2-after-generation.png`});
  const bodyAfter = await page.locator("body").innerText().catch(()=>"");
  const clarificationRerender = /Move to Suggested Additional References/i.test(bodyAfter);
  log("clarification re-rendered (loop check): "+clarificationRerender);
  const refuseLines = bodyAfter.split("\n").filter(l=>[/cannot|denied|failed|could not be supported|honest refusal|question/i.test(l)]).slice(0,16);
  log("outcome lines: "+JSON.stringify(refuseLines));
  if(newProposal){
    const np = await fetch(`http://127.0.0.1:5000/api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/pending`,{headers:{Cookie:jar}}).then(r=>r.json()).then(j=>j.proposals.find(p=>p.proposalId===newProposal.proposalId));
    log("new proposal clarification: "+JSON.stringify(np?.clarification));
    log("new proposal requiresClarification: "+np?.requiresClarification);
    fs.writeFileSync(`${OUT}/s2-move-v2-result.json`,JSON.stringify({newProposal:np,clarificationRerender,refuseLines,submitPayloads},null,2));
  } else {
    log("no follow-up proposal found in time");
    fs.writeFileSync(`${OUT}/s2-move-v2-result.json`,JSON.stringify({newProposal:null,clarificationRerender,submitPayloads,timeout:true},null,2));
  }
} else {
  log("move button not visible — cannot complete S2 UI step; body="+fullBody.slice(300,900));
  fs.writeFileSync(`${OUT}/s2-move-v2-result.json`,JSON.stringify({moveVisible:false,buttons:allBtns},null,2));
}
await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
