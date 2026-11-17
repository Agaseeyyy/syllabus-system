const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s2-payload-capture.log`;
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
    // Look for selectedBookIds / book id in any POST body
    if (pd.includes("cmu1j0cma018b9g8k0cl0vf4b") || pd.includes("selectedBookIds") || pd.includes("Suggested Additional References") || pd.includes("generate")) {
      posts.push({url:r.url().slice(0,150), body:pd.slice(0,3000)});
      log("POST captured (len "+pd.length+"): "+pd.slice(0,300));
    }
  }
});
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
try{ await page.waitForFunction(()=>!document.body.innerText.includes("Rendering"),{timeout:20000}); }catch{}
await page.waitForTimeout(2500);
await page.locator("button:has-text('SAM')").first().click().catch(()=>{});
await page.waitForTimeout(2000);
// Find move button
const moveBtn = page.getByRole("button",{name:/Move to Suggested Additional References/i}).first();
let visible = await moveBtn.isVisible().catch(()=>false);
log("move button visible initially="+visible);
if(!visible){
  await page.getByRole("button",{name:/V\. LEARNING PLAN|LEARNING PLAN/i}).first().click().catch(()=>{});
  await page.waitForTimeout(2000);
  visible = await moveBtn.isVisible().catch(()=>false);
  log("move button visible after LP="+visible);
}
if(!visible){
  // The pending proposal might be gone/expired. Check.
  const pending = await fetch("http://127.0.0.1:5000/api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/pending",{headers:{Cookie:jar}}).then(r=>r.json()).catch(()=>({proposals:[]}));
  log("current pending: "+pending.proposals.map(p=>p.proposalId+" clar="+(p.clarification?.kind||"none")).join("; "));
}
if(visible){
  await moveBtn.click();
  log("clicked Move to Suggested Additional References");
  await page.waitForTimeout(15000); // let the server action fire
  log("captured POSTs: "+posts.length);
  for(const p of posts) log("  URL="+p.url+" BODY="+p.body.slice(0,500));
}
fs.writeFileSync(`${OUT}/s2-payload-capture.json`,JSON.stringify({visible,posts},null,2));
await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
