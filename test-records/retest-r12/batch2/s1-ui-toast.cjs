const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s1-ui-toast.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies = jar.split(";").map(s=>{const i=s.indexOf("=");return {name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const toasts = [];
page.on("console", m=>{ if(/toast|error|409|410|expired|conflict/i.test(m.text())) log("CONSOLE "+m.type()+": "+m.text().slice(0,250)); });
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
await page.waitForTimeout(4000);
// Open review banner
const review = page.getByRole("button",{name:/Review \d/i}).first();
if(await review.isVisible().catch(()=>false)){ await review.click(); await page.waitForTimeout(2000); log("opened review banner"); }
else log("no review banner button visible");
const bodyBefore = await page.locator("body").innerText();
log("review area snippet: "+JSON.stringify(bodyBefore.slice(-800)));
// Find Accept control
const accept = page.getByRole("button",{name:/^(Accept|Apply)( all| suggestion| section| edit)?$/i}).first();
const acceptAll = page.getByRole("button",{name:/Accept all|Apply all/i}).first();
const target = await accept.isVisible().catch(()=>false) ? accept : acceptAll;
const visible = await target.isVisible().catch(()=>false);
log("accept visible="+visible+(visible?" label="+JSON.stringify(await target.innerText()):""));
if(visible){
  await target.click().catch(e=>log("click error: "+e.message));
  await page.waitForTimeout(4000);
  const bodyAfter = await page.locator("body").innerText();
  const lines = bodyAfter.split("\n").filter(l=>/expired|conflict|stale|refresh|generate a new suggestion|cannot|denied|error/i.test(l));
  log("refusal-related text: "+JSON.stringify(lines.slice(0,10)));
  // Sonner toasts usually have role=status or data-sonner-toast
  const sonner = await page.locator("[data-sonner-toast]").allInnerTexts().catch(()=>[]);
  log("sonner toasts: "+JSON.stringify(sonner));
}
await page.screenshot({path:`${OUT}/s1-ui-toast.png`});
fs.writeFileSync(`${OUT}/s1-ui-toast-result.json`,JSON.stringify({log:fs.readFileSync(LOG,"utf8")},null,1));
await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
