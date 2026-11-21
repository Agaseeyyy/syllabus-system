const fs = require('fs');
const rows = JSON.parse(fs.readFileSync('/tmp/opencode/week8/learning_plan.json','utf8'));
const w8 = rows[4];
fs.writeFileSync('/tmp/opencode/week8/week8_row_verbatim.json', JSON.stringify(w8,null,2));
fs.writeFileSync('/tmp/opencode/week8/week8_referenceMapping_verbatim.json', JSON.stringify(w8._referenceMapping,null,2));
console.log('=== WEEK 8 ROW (verbatim JSON) ===');
console.log(JSON.stringify(w8,null,2));
