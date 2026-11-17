const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s2-move-to-additional.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies = jar.split(";").map(s=>{const i=s.indexOf("=");return {name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const actionBodies = [];
page.on("request", r => {
  if (r.method() === "POST" && /syllabi-list|mode=edit/.test(r.url())) {
    const pd = r.postData() ?? "";
    actionBodies.push({ url: r.url().slice(0,200), len: pd.length, snippet: pd.slice(0,400) });
  }
});
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
await page.waitForTimeout(4000);
// Open review banner if needed
const review = page.getByRole("button",{name:/Review \d/i}).first();
if(await review.isVisible().catch(()=>false)){ await review.click(); await page.waitForTimeout(2000); log("opened review banner"); }
// Confirm clarification card with both buttons
const btnMove = page.getByRole("button",{name:/Move to Suggested Additional References/i}).first();
const btnExclude = page.getByRole("button",{name:/Don't include/i}).first();
log("clarification buttons: move="+await btnMove.isVisible().catch(()=>false)+" exclude="+await btnExclude.isVisible().catch(()=>false));
await page.screenshot({path:`${OUT}/s2-before-move.png`});
if(!await btnMove.isVisible().catch(()=>false)){ log("MOVE BUTTON NOT VISIBLE — cannot run S2 UI step"); await browser.close(); process.exit(2); }
await btnMove.click();
log("clicked Move to Suggested Additional References");
// Wait for follow-up job to start & finish. Watch backend pending proposals for the new one.
const deadline = Date.now() + 120000;
let newProposal = null;
const beforeIds = new Set(["prop_4b6c63cd57023b8690998fdf"]);
while(Date.now() < deadline){
  await page.waitForTimeout(3000);
  try {
    const pr = await fetch("http://127.0.0.1:5000/api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/pending",{headers:{Cookie:jar}});
    const pj = await pr.json();
    const cand = (pj.proposals||[]).find(p=>!beforeIds.has(p.proposalId));
    if(cand){ newProposal = cand; log("new proposal detected: "+cand.proposalId+" requestId="+cand.requestId); break; }
  } catch(e){ log("pending fetch error: "+e.message); }
}
log("action POSTs captured: "+actionBodies.length);
for(const a of actionBodies.slice(-10)) log("  ACTION "+JSON.stringify(a));
await page.screenshot({path:`${OUT}/s2-after-move.png`});
// Capture UI text for loop/refusal check
const bodyText = await page.locator("body").innerText().catch(()=>"");
log("clarification re-render? "+/Move to Suggested Additional References/i.test(bodyText));
const refusalLines = bodyText.split("\n").filter(l=>/cannot|unsupported|could not|refus|denied|failed|error/i.test(l));
log("refusal-ish lines: "+JSON.stringify(refusalLines.slice(0,12)));
fs.writeFileSync(`${OUT}/s2-move-result.json`,JSON.stringify({newProposal,actionBodies,clarificationRerender:/Move to Suggested Additional References/i.test(bodyText),refusalLines:refusalLines.slice(0,20),bodyTail:bodyText.slice(-1500)},null,2));
await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
