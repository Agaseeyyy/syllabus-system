const fs=require('fs');
const g=require('./proposal_groups.json');
const re=g[0].metadata.referenceEvidence;
fs.writeFileSync('/tmp/opencode/week8/proposal_referenceEvidence.json', JSON.stringify(re,null,2));
console.log('referenceEvidence type:', Array.isArray(re)?'array len '+re.length:typeof re);
console.log(JSON.stringify(re,null,2).slice(0,6000));
