const fs = require("fs");
const path = require("path");
const { chromium } = require("/home/agaseeyyy/.config/nvm/versions/node/v22.23.1/lib/node_modules/@playwright/mcp/node_modules/playwright-core");
const autoscrollSource = fs.readFileSync("/home/agaseeyyy/Downloads/netacad-autoanswer-main/autoscroll.js", "utf8");
const chromeStub = fs.readFileSync("/tmp/opencode/autoscroll-test/chrome-stub.js", "utf8");
const html = `<!doctype html><html><head><style>
body { margin:0 } .layout{display:flex;gap:20px;padding:20px}
page-view{display:block;width:640px;height:600px;overflow-y:auto;border:1px solid #ccc}
.course-sidebar{width:240px;height:600px;overflow:auto;border:1px solid #ccc;padding:10px;box-sizing:border-box}
.course-sidebar ul{list-style:none;margin:0;padding:0}.course-sidebar li{padding:8px;border-bottom:1px solid #eee}
</style></head><body><app-root id="appRoot"></app-root><script>
const appRoot=document.getElementById('appRoot'); const appShadow=appRoot.attachShadow({mode:'open'});
appShadow.innerHTML='<div class="layout"><page-view id="pageView"></page-view><nav class="course-sidebar"><ul><li class="completed"><a href="#">1.1 Introduction</a></li><li class="completed"><a href="#">1.2 Basics</a></li><li id="currentItem" class="active incomplete"><a href="#">1.3 Current Lesson</a></li><li><a href="#">1.4 Next Lesson</a></li></ul></nav></div>';
const pv=appShadow.getElementById('pageView'); const pvShadow=pv.attachShadow({mode:'open'});
pvShadow.innerHTML='<div style="padding:24px"><h2 id="heading">Lesson 1</h2><div style="height:1500px;background:#eef"></div><button id="next" style="position:fixed;right:30px;bottom:30px">Next</button></div>';
</script><script>${chromeStub}</script></body></html>`;
const file = "/tmp/opencode/autoscroll-test/debug-mock.html"; fs.writeFileSync(file, html);
(async()=>{
 const browser = await chromium.launch({ executablePath:"/home/agaseeyyy/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell", headless:true, args:["--no-sandbox"]});
 const page = await browser.newPage({ viewport:{width:1280,height:900} });
 await page.goto("file://"+file);
 const dom = await page.evaluate(() => {
   const app = document.getElementById('appRoot');
   const sr = app.shadowRoot;
   const nav = sr.querySelector('nav.course-sidebar');
   const a = nav.querySelector('a');
   const li = nav.querySelector('li');
   const r = (el) => { const b = el.getBoundingClientRect(); return {w:b.width,h:b.height,top:b.top,left:b.left,connected:el.isConnected,rects:el.getClientRects().length}; };
   return {
     appRoot: r(app), nav: r(nav), li: r(li), a: r(a),
     navMatching: document.querySelectorAll('nav').length,
     shadowNav: !!nav,
     itemTags: [...nav.querySelectorAll('a,button,li')].map(e=>({tag:e.tagName,text:e.innerText,classes:e.className})),
   };
 });
 console.log("DOM", JSON.stringify(dom,null,2));
 await page.addScriptTag({content: autoscrollSource});
 await page.waitForFunction(()=>!!window.netacadAutoScroll);
 const scan = await page.evaluate(()=> {
   const s = window.netacadAutoScroll.scanSidebar();
   return s ? {knownCount:s.knownCount, items:s.items.map(i=>({label:i.label,status:i.status,active:i.active}))} : null;
 });
 console.log("SCAN", JSON.stringify(scan,null,2));
 await browser.close();
})();
