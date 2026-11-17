const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT="/tmp/opencode/retest-r12/batch2";const LOG=`${OUT}/s5-submit-v3.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar=fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies=jar.split(";").map(s=>{const i=s.indexOf("=");return{name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const browser=await chromium.launch({headless:true});
const ctx=await browser.newContext({viewport:{width:1440,height:900}});
await ctx.addCookies(cookies);
const page=await ctx.newPage();
const posts=[];
page.on("request",r=>{if(r.method()==="POST"){const b=r.postData()||"";if(b.length>40)posts.push({url:r.url().slice(0,120),body:b});}});
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
try{await page.waitForFunction(()=>!document.body.innerText.includes("Rendering"),{timeout:20000});}catch{}
await page.waitForTimeout(2500);
await page.locator("button:has-text('SAM')").first().click().catch(()=>{});
await page.waitForTimeout(1200);
await page.getByRole("tab",{name:/Books/i}).first().click().catch(()=>{});
await page.waitForTimeout(800);
const si=page.getByPlaceholder(/Search by title, author, or topic/i).first();
await si.fill("cisco");
await page.getByRole("button",{name:/^Search$/i}).first().click();
await page.waitForTimeout(5000);
const cards=page.locator("[data-book-id]");
const n=await cards.count();
const targetCard=cards.nth(3);
const targetId=await targetCard.getAttribute("data-book-id");
await targetCard.getByRole("checkbox").first().click();
log("selected card #3 id="+targetId+" (total "+n+" cards)");
await page.getByRole("button",{name:/Add source/i}).first().click();
await page.waitForTimeout(800);
await page.getByRole("tab",{name:/Assist/i}).first().click().catch(()=>{});
await page.waitForTimeout(1000);
const composer=page.getByLabel("Instruction for SAM").first();
const cv=await composer.isVisible().catch(()=>false);
log("composer visible="+cv);
if(cv){
  await composer.fill("Add the selected books to Weeks 5-6 of the Learning Plan.");
  const genBtn=page.getByRole("button",{name:/Generate syllabus update|Generate selected sections/i}).first();
  const gv=await genBtn.isVisible().catch(()=>false);
  log("generate button visible="+gv);
  if(gv){ await genBtn.click(); log("clicked Generate syllabus update"); }
  await page.waitForTimeout(12000);
}
log("posts captured="+posts.length);
for(const p of posts){
  const hasT=p.body.includes(targetId);
  if(hasT||p.body.includes("selectedBookIds")) log("MATCH: url="+p.url+" targetPresent="+hasT+" len="+p.body.length);
}
fs.writeFileSync(`${OUT}/s5-submit-v3-result.json`,JSON.stringify({targetId,posts},null,2));
await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
