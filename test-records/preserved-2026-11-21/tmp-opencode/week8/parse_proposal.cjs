const fs = require('fs');
const groups = JSON.parse(fs.readFileSync('/tmp/opencode/week8/proposal_groups.json','utf8'));
console.log('GROUPS:', groups.length);
groups.forEach((g,i)=>{
  console.log(`\n=== GROUP ${i} id=${g.id} op=${g.operation} target=${g.targetSection} ===`);
  console.log('group keys:', Object.keys(g).join(', '));
  const md = g.metadata||{};
  console.log('metadata keys:', Object.keys(md).join(', '));
  // find changes
  const changes = g.changes||[];
  console.log('changes(n):', changes.length, 'change keys sample:', changes[0]?Object.keys(changes[0]).join(', '):'n/a');
  changes.forEach((c,j)=>{
    const ck = Object.keys(c);
    console.log(`  change[${j}] keys: ${ck.join(', ')}`);
    if(c.metadata) console.log(`    change[${j}].metadata keys: ${Object.keys(c.metadata).join(', ')}`);
  });
});
