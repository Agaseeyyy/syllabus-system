const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const fs = require("node:fs");
(async () => {
const OUT = "/tmp/opencode/retest-r12/batch2";
const LOG = `${OUT}/s5-browser.log`;
function log(m){const l=`[${new Date().toISOString()}] ${m}`;console.log(l);fs.appendFileSync(LOG,l+"\n");}
const jar = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt","utf8").trim();
const cookies = jar.split(";").map(s=>{const i=s.indexOf("=");return {name:s.slice(0,i).trim(),value:s.slice(i+1).trim(),url:"http://localhost:3000"};});
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const searchPayloads = [];
page.on("request", r => {
  if(r.url().includes("/api/v1/book-lookup/search") && r.method()==="POST"){
    searchPayloads.push({body: (r.postData()||"").slice(0,500)});
    log("SEARCH REQUEST body="+r.postData()?.slice(0,200));
  }
});
// === Open editor with the fil-b2 proposal pending ===
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit",{waitUntil:"domcontentloaded"});
await page.waitForTimeout(3000);
// Navigate to "V. LEARNING PLAN" section.
const lpNav = page.getByRole("button",{name:/V\. LEARNING PLAN|Learning Plan/i}).first();
if(await lpNav.isVisible().catch(()=>false)){ await lpNav.click(); await page.waitForTimeout(1500); log("navigated to Learning Plan"); }
else log("Learning Plan nav not found");
// Open SAM panel.
const samBtn = page.getByRole("button",{name:/SAM/i}).first();
if(await samBtn.isVisible().catch(()=>false)){ await samBtn.click(); await page.waitForTimeout(2000); log("SAM opened"); }
// Also try any button with AI text inside the LP section
await page.screenshot({path:`${OUT}/s5-lp-section.png`});
const allBtns = await page.getByRole("button").allInnerTexts().catch(()=>[]);
log("buttons: "+JSON.stringify(allBtns.filter(t=>t.length<80).slice(0,50)));
// Locate clarification card (it may be inside the SAM pane already).
const bodyText = await page.locator("body").innerText().catch(()=>"");
log("body snippet (LP): "+bodyText.slice(-1200));

// --- S5.1: Filipino UI rendering check ---
// The fil-b2 proposal should be in the review panel. Look for clarification card buttons.
const btnMove = page.getByRole("button",{name:/Move to Suggested Additional References/i}).first();
const btnExclude = page.getByRole("button",{name:/Don.t include|Don't include/i}).first();
const moveVis = await btnMove.isVisible().catch(()=>false);
const excludeVis = await btnExclude.isVisible().catch(()=>false);
log("S5.1 clarification card: moveVisible="+moveVis+" excludeVisible="+excludeVis);
await page.screenshot({path:`${OUT}/fil-ui.png`});
// Assert: no reviewer prose leaked, no encoding artifacts.
const hasClarCard = moveVis || excludeVis;
const hasEncodingArtifacts = /Ã|â€|ufffd|\?{3,}|replacement character/i.test(bodyText);
const hasReviewerProse = /supported bookIds|citationRequest|requestedCount|clarificationPrompt/i.test(bodyText);
log("S5.1 assertions: card="+hasClarCard+" noEncoding="+(! hasEncodingArtifacts)+" noProse="+(! hasReviewerProse));

// --- S5.2: Books tab search fail-closed ---
// Look for the Books tab in the AI copilot panel.
const booksTab = page.getByRole("tab",{name:/Books|Catalog|Search/i}).first();
const booksTabVisible = await booksTab.isVisible().catch(()=>false);
log("Books tab visible: "+booksTabVisible);
if(booksTabVisible){ await booksTab.click(); await page.waitForTimeout(1000); }
// Find search input.
const searchInput = page.getByPlaceholder(/Search|search book|title, author/i).first();
const searchVisible = await searchInput.isVisible().catch(()=>false);
log("search input visible: "+searchVisible);
let zeroBooksResult = false;
let ambiguousResult = {};
if(searchVisible){
  // Nonsense search: assert ZERO result cards.
  await searchInput.fill("xqzxqzxqzxqzxqz_nonsense_9999");
  await searchInput.press("Enter");
  await page.waitForTimeout(3000);
  const cards = page.locator("[data-book-id]");
  const cardCount = await cards.count().catch(()=>0);
  log("nonsense search result card count="+cardCount);
  zeroBooksResult = cardCount === 0;
  await page.screenshot({path:`${OUT}/s5-search-nonsense.png`});
  // Ambiguous search: search a shared title fragment.
  await searchInput.fill("network");
  await searchInput.press("Enter");
  await page.waitForTimeout(4000);
  const ids = await page.locator("[data-book-id]").evaluateAll(els=>els.map(el=>el.getAttribute("data-book-id"))).catch(()=>[]);
  const distinct = new Set(ids.filter(Boolean));
  log("ambiguous 'network' search: "+ids.length+" cards, "+distinct.size+" distinct IDs: "+JSON.stringify([...distinct].slice(0,8)));
  await page.screenshot({path:`${OUT}/s5-search-network.png`});
  // Select one and capture the submit payload.
  const firstCard = page.locator("[data-book-id]").first();
  const firstId = await firstCard.getAttribute("data-book-id").catch(()=>null);
  log("first book-id: "+firstId);
  if(firstId){
    const checkbox = firstCard.getByRole("checkbox").first();
    if(await checkbox.isVisible().catch(()=>false)){ await checkbox.click(); await page.waitForTimeout(500); log("selected book "+firstId); }
  }
  ambiguousResult = { count: ids.length, distinctIds: [...distinct], firstId };
}
fs.writeFileSync(`${OUT}/s5-result.json`, JSON.stringify({
  s5_1: { hasClarCard, moveVisible: moveVis, excludeVisible: excludeVis, noEncodingArtifacts: !hasEncodingArtifacts, noReviewerProse: !hasReviewerProse },
  s5_2: { zeroBooksResult, ambiguousResult, searchPayloads },
  buttons: allBtns.slice(0,50),
}, null, 2));
await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
