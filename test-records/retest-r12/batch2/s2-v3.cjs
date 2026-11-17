const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s2-v3.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies = jar.split(";").map(s=>{const i=s.indexOf("=");return {name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const PROP_ID = "prop_4b6c63cd57023b8690998fdf"; // mv-1 proposal (target for S2)
const generateSubmits = [];
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
// Watch for generate-syllabus POSTs from the browser (Next.js internal)
page.on("request", r => {
  const u = r.url();
  if (r.method() === "POST" && u.includes("generate-syllabus")) {
    const pd = r.postData() || "";
    generateSubmits.push(pd.slice(0, 2000));
    log("BROWSER GENERATE POST: "+pd.slice(0,300));
  }
});
// Navigate directly to LP section via URL hash / section nav.
// The URL is the same but we'll click "V. LEARNING PLAN" in the nav.
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
await page.waitForTimeout(5000); // give time for hydration and pending proposals to load
// Scroll the main sidebar on the left and click the LEARNING PLAN entry
const navLP = page.getByText(/V\. LEARNING PLAN|V\. Learning Plan/i).first();
if(await navLP.isVisible().catch(()=>false)){ await navLP.click(); await page.waitForTimeout(2000); log("clicked LP nav"); }
await page.screenshot({path:`${OUT}/s2-v3-lp.png`});
let bodyText = await page.locator("body").innerText().catch(()=>"");
log("LP body snippet (end): "+bodyText.slice(-400));
// With the fil-b2 as newest proposal, the clarification card should show here.
// Try all ways to find the buttons.
const btnMove = page.getByRole("button",{name:/Move to Suggested Additional References/i}).first();
const btnExclude = page.getByRole("button",{name:/Don.t include|Don't include/i}).first();
const moveVis = await btnMove.isVisible().catch(()=>false);
const excludeVis = await btnExclude.isVisible().catch(()=>false);
log("clarification buttons (LP): move="+moveVis+" exclude="+excludeVis);
if(!moveVis){
  // Try scrolling within the page
  await page.keyboard.press("End");
  await page.waitForTimeout(1000);
  log("move still: "+await btnMove.isVisible().catch(()=>false));
  await page.screenshot({path:`${OUT}/s2-v3-lp-end.png`});
  // Try waiting more for the AI panel to load
  await page.waitForTimeout(3000);
  log("after wait, move: "+await btnMove.isVisible().catch(()=>false));
}
// At this point capture what we can.
bodyText = await page.locator("body").innerText().catch(()=>"");
const hasMoveText = /Move to Suggested Additional References/.test(bodyText);
const hasExcludeText = /Don.t include/.test(bodyText);
log("text scan: hasMoveText="+hasMoveText+" hasExcludeText="+hasExcludeText);
log("snippet containing 'data center' or 'Cisco': "+bodyText.includes("data center")+" / "+bodyText.includes("Cisco"));
log("snippet containing 'unsupported': "+bodyText.includes("unsupported"));
// Before clicking, save the set of pending proposals.
const beforePendingRes = await fetch("http://127.0.0.1:5000/api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/pending",{headers:{Cookie:jar}}).then(r=>r.json()).catch(()=>({proposals:[]}));
const beforeIds = new Set(beforePendingRes.proposals.map(p=>p.proposalId));
log("before pending: "+[...beforeIds].join(","));
if(hasMoveText){
  const moveFinal = page.getByRole("button",{name:/Move to Suggested Additional References/i}).first();
  if(await moveFinal.isVisible().catch(()=>false)){
    await moveFinal.click();
    log("CLICKED Move to Suggested Additional References");
    // Wait for follow-up generation.
    const dl = Date.now() + 120000;
    let newProp = null;
    while(Date.now() < dl){
      await page.waitForTimeout(5000);
      const pr = await fetch("http://127.0.0.1:5000/api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/pending",{headers:{Cookie:jar}}).then(r=>r.json()).catch(()=>({proposals:[]}));
      const cand = pr.proposals.find(p=>!beforeIds.has(p.proposalId));
      if(cand){ newProp = cand; log("follow-up proposal: "+cand.proposalId+" requestId="+cand.requestId); break; }
      log("waiting... "+pr.proposals.length+" proposals");
    }
    await page.screenshot({path:`${OUT}/s2-v3-after-move.png`});
    const bodyAfter = await page.locator("body").innerText().catch(()=>"");
    const clarRerender = /Move to Suggested Additional References/i.test(bodyAfter);
    log("clarification re-render (loop): "+clarRerender);
    if(newProp){
      // Fetch full proposal details to inspect kind/selectedBookIds.
      const np = await fetch("http://127.0.0.1:5000/api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/pending",{headers:{Cookie:jar}}).then(r=>r.json()).then(j=>j.proposals.find(p=>p.proposalId===newProp.proposalId));
      log("new proposal clar: "+JSON.stringify(np?.clarification));
      // Also check the underlying job for events.
      fs.writeFileSync(`${OUT}/s2-followup-proposal.json`,JSON.stringify({newProp:np,clarRerender,generateSubmits},null,2));
    } else {
      log("no follow-up proposal in 120s; generateSubmits="+JSON.stringify(generateSubmits));
      fs.writeFileSync(`${OUT}/s2-followup-proposal.json`,JSON.stringify({timeout:true,clarRerender,generateSubmits},null,2));
    }
  }
} else {
  log("Move button text not found in body; capturing full body tail");
  fs.writeFileSync(`${OUT}/s2-body-debug.txt`, bodyText);
  fs.writeFileSync(`${OUT}/s2-followup-proposal.json`,JSON.stringify({noCard:true,generateSubmits},null,2));
}
await browser.close();
})().catch(e=>{console.error(e);fs.appendFileSync(`${OUT}/s2-v3.log`,"ERROR: "+e.message+"\n");process.exit(1);});
