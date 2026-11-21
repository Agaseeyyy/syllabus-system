const { parseFragment, serialize } = require('parse5');
const fs = require('fs');
const job = JSON.parse(fs.readFileSync('/tmp/opencode/b4/OPS1-job.json','utf8'));
const draft = JSON.parse(fs.readFileSync('/tmp/opencode/b4/draft-before.json','utf8'));
const p = job.final.result.proposal;
const g = p.groups[0];
const current = draft.contents[g.targetSection];
const ops = g.metadata.operations;
const byId = new Map(ops.map(o=>[o.id,o]));
const root = parseFragment(current);
function nodeAtPath(root, path){
  let n = root;
  for (const i of path) { n = n.childNodes?.[i]; if(!n) return null; }
  return n;
}
function setText(n, text){
  if (!n) return false;
  if (n.nodeName === '#text') { n.value = text; return true; }
  if (!n.childNodes) return false;
  const textKids = n.childNodes.filter(c=>c.nodeName==='#text');
  if (textKids.length){ textKids[0].value = text; textKids.slice(1).forEach(k=>{ n.childNodes.splice(n.childNodes.indexOf(k),1); }); }
  else n.childNodes.unshift({nodeName:'#text', value:text, parentNode:n});
  return true;
}
let applied=0, missed=[];
for (const v of g.changes.values){
  const op = byId.get(v.operationId);
  const path = op?.location?.before?.path ?? op?.location?.after?.path;
  const n = nodeAtPath(root, path||[]);
  const text = typeof v.value === 'string' ? v.value : v.value?.text;
  if (n && setText(n, text)) applied++; else missed.push({id:v.operationId,path,node:n?.nodeName});
}
const out = serialize(root);
const expected = job.final.result.suggestion[g.targetSection];
console.log('applied',applied,'missed',missed.length, missed.slice(0,3));
console.log('out len',out.length,'expected len',expected.length,'equal',out===expected);
if(out!==expected){
  // find first difference
  let i=0; while(i<Math.min(out.length,expected.length)&&out[i]===expected[i]) i++;
  console.log('first diff at',i,'out',JSON.stringify(out.slice(i-60,i+120)),'exp',JSON.stringify(expected.slice(i-60,i+120)));
}
