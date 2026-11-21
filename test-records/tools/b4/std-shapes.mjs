import { chromium } from "playwright";
import fs from "node:fs";
const jar = fs.readFileSync("/tmp/opencode/b4/cookies.txt", "utf8").trim();
const cookies = jar.split(";").map(p => { const i = p.indexOf("="); return { name: p.slice(0,i).trim(), value: p.slice(i+1).trim(), url: "http://localhost:3000" }; });
const b = await chromium.launch({headless:true}); const c = await b.newContext({viewport:{width:1600,height:1200}}); await c.addCookies(cookies);
const page = await c.newPage();
await page.goto("http://localhost:3000/instructors/syllabi-list/cmwhd5bsz0000nysekudhr3ec?mode=edit",{waitUntil:"domcontentloaded"});
await page.waitForTimeout(6000);
const badge=page.locator("button").filter({hasText:/Review\s*\d+/}).first(); if(await badge.count()){await badge.click();await page.waitForTimeout(1000);}
const rs=page.getByRole("button",{name:"Review sections"}).first(); if(await rs.count()){await rs.click();await page.waitForTimeout(2000);}
const sec=page.getByRole("button",{name:/Suggested Additional/i}).first(); if(await sec.count()){await sec.click();await page.waitForTimeout(2500);}
const shapes=await page.evaluate(()=>{
  const q=s=>[...document.querySelectorAll(s)];
  return {
    strongBooksCount:q("strong").filter(s=>/^books$/i.test((s.textContent??"").trim())).length,
    listEnvelopes:q("ul,ol").filter(u=>/data-list-style/i.test(u.outerHTML)).length,
    reviewPanels:q(".rich-text-content, [data-suggestion], [class*=diff]").length,
    acceptButtons:q("button").filter(x=>/Accept|Apply/i.test(x.textContent??"")).map(x=>x.textContent.trim()).slice(0,8),
    objectObject:(document.body.innerText.match(/\[object Object\]/g)??[]).length,
  };
});
fs.writeFileSync("/tmp/opencode/b4/PHASE3-STD-shapes.json",JSON.stringify(shapes,null,2));
console.log(JSON.stringify(shapes));
await b.close();
