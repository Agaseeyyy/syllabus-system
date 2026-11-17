const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT="/tmp/opencode/retest-r12/batch2";const LOG=`${OUT}/s5-submit-v4.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar=fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies=jar.split(";").map(s=>{const i=s.indexOf("=");return{name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const browser=await chromium.launch({headless:true});
const ctx=await browser.newContext({viewport:{width:1440,height:900}});
await ctx.addCookies(cookies);
const page=await ctx.newPage();
const posts=[];
page.on("request",r=>{if(r.method()==="POST"){const b=r.postData()||"";if(b.length>100)posts.push({url:r.url().slice(0,120),body:b});}});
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
const targetCard=cards.nth(2);
const targetId=await targetCard.getAttribute("data-book-id");
await targetCard.getByRole("checkbox").first().click();
log("selected id="+targetId);
await page.waitForTimeout(500);
// Click the panel's "Add source" (the one in the results header, not the Assist tab)
const resultsHeader = page.locator("text=/\\d+ result.*selected/i").first();
const addBtn = page.getByRole("button",{name:/^Add source(s)?( \(\d+\))?$/}).first();
const av = await addBtn.isVisible().catch(()=>false);
log("panel Add source visible="+av+" label="+(av?await addBtn.innerText():"-"));
if(av){ await addBtn.click(); log("clicked panel Add source"); await page.waitForTimeout(1000); }
await page.getByRole("tab",{name:/Assist/i}).first().click().catch(()=>{});
await page.waitForTimeout(1000);
// verify chip count
const bodyTxt = await page.locator("body").innerText();
const chipMatch = bodyTxt.match(/Add source \((\d+)\)/);
log("chip: "+(chipMatch?chipMatch[0]:"none"));
const composer=page.getByLabel("Instruction for SAM").first();
if(await composer.isVisible().catch(()=>false)){
  await composer.fill("Add the selected books to Weeks 5-6 of the Learning Plan.");
  await page.getByRole("button",{name:/Generate syllabus update/i}).first().click();
  log("clicked generate");
  await page.waitForTimeout(12000);
}
log("posts="+posts.length);
let found=null;
for(const p of posts){ if(p.body.includes("selectedBookIds")){ found=p; break; } }
if(found){
  const m=found.body.match(/"selectedBookIds":\[[^\]]*\]/);
  log("selectedBookIds JSON: "+(m?m[0]:"(no direct match)")+" | target present="+found.body.includes(targetId));
  fs.writeFileSync(`${OUT}/s5-submit-v4-result.json`,JSON.stringify({targetId,selectedBookIds:m?m[0]:null,targetPresent:found.body.includes(targetId),bodyLen:found.body.length},null,2));
} else {
  // dump keys seen
  log("no selectedBookIds found; post bodies: "+posts.map(p=>p.body.slice(0,60)).join(" | "));
  fs.writeFileSync(`${OUT}/s5-submit-v4-result.json`,JSON.stringify({targetId,found:false,posts:posts.map(p=>({len:p.body.length,head:p.body.slice(0,80)}))},null,2));
}
await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
