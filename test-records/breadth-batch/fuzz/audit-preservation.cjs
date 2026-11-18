// Deep content-preservation audit for done runs (manual review aid). TEST-ONLY.
const fs = require("fs"); const path = require("path");
const OUT = "/tmp/opencode/fuzz/runs-fuzz";
const read = (d,n)=>{const p=path.join(d,n);return fs.existsSync(p)?JSON.parse(fs.readFileSync(p,"utf8")):null;};
function plain(s){return String(s??"").replace(/<li[^>]*>/gi,"\n").replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").replace(/\s+/g," ").trim();}
function lines(s){return plain(s).split(/\n/).map(x=>x.trim()).filter(x=>x.length>=14);}
for (const name of fs.readdirSync(OUT).sort()) {
  const dir=path.join(OUT,name);
  const term=read(dir,"terminal.json"); const prop=read(dir,"proposal.json"); const before=read(dir,"draft-before.json");
  if (!term || term.status!=="done" || !prop?.proposalId || !before) continue;
  console.log("\n###",name,prop.proposalId);
  for (const g of prop.groups||[]) {
    const cur = Array.isArray(before.contents?.[g.targetSection]) ? before.contents[g.targetSection] : [];
    const ch = g.changes;
    let dropped = [];
    if (Array.isArray(ch) && ch.length && typeof ch[0]==="object") {
      for (let i=0;i<ch.length;i++) {
        const row=ch[i]; const c=(row._rowId&&cur.find(r=>r?._rowId===row._rowId))||cur[i]||{};
        for (const [f,v] of Object.entries(row)) {
          if (f.startsWith("_")||typeof v!=="string"||typeof c[f]!=="string"||!c[f].trim()) continue;
          const newT=plain(v); const miss=lines(c[f]).filter(l=>!newT.includes(l));
          if (miss.length) dropped.push({row:i+1,field:f,old:c[f].slice(0,120),missing:miss.slice(0,2),new:v.slice(0,120)});
        }
      }
    }
    console.log(`  ${g.id} ${g.operation} ${g.targetSection}: changes=${Array.isArray(ch)?ch.length:"?"} droppedLineCases=${dropped.length}`);
    for (const d of dropped.slice(0,4)) console.log("    ", JSON.stringify(d));
  }
}
