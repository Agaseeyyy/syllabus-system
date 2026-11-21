const { parseFragment, serialize, parse } = require('parse5');
const fs = require('fs');
const job = JSON.parse(fs.readFileSync('/tmp/opencode/b4/draft-before.json','utf8'));
// V1 job uses a different fixture state; use stored payload currentContents from that run
const payload = JSON.parse(fs.readFileSync('test-records/consolidate/payload-V1.json','utf8'));
const j = JSON.parse(fs.readFileSync('test-records/consolidate/V1-job.json','utf8'));
const g=j.final.result.proposal.groups[0];
const current = payload.currentContents[g.targetSection];
console.log('current len',current.length, 'expected suggestion len', j.final.result.suggestion[g.targetSection].length);
const ops=g.metadata.operations, byId=new Map(ops.map(o=>[o.id,o]));
const v=g.changes.values[0]; const op=byId.get(v.operationId);
console.log('op kind',op.kind,'before',JSON.stringify(op.location.before),'after',JSON.stringify(op.location.after));
console.log('value.text len',v.value.text.length,'marks',JSON.stringify(v.value.marks).slice(0,400));
