const test = require('node:test');
const assert = require('node:assert/strict');

test('semantic relevance resolves generic generation prompts without embedding false positives', async () => {
  const instructionPath = require.resolve('../src/modules/ai/guard/instruction-guard');
  const relevancePath = require.resolve('../src/modules/ai/guard/prompt-relevance');
  const guardPath = require.resolve('../src/modules/ai/guard/generation-guards');
  for (const p of [instructionPath,relevancePath]) require(p);
  const originals = new Map([instructionPath,relevancePath,guardPath].map(p => [p,require.cache[p]]));
  let verdict = { evaluated: true, verdict: 'relevant', offSubject: false };
  let tier = 2;
  require.cache[instructionPath] = { ...require.cache[instructionPath], exports: { classifyInstruction: async instruction => instruction === 'Generic request' ? { offCourse:true,tier,message:'Low embedding similarity' } : {offCourse:false} } };
  require.cache[relevancePath] = { ...require.cache[relevancePath], exports: { classifyPromptRelevance: async () => verdict } };
  delete require.cache[guardPath];
  try {
    const {runGenerationGuards}=require(guardPath);
    const params={instruction:'Generic request',course:{title:'Any course'},effectiveCourseDescription:'Course subject.',onEvent:()=>{}};
    assert.equal(await runGenerationGuards(params), null);
    verdict={evaluated:true,verdict:'off_subject',offSubject:true};
    await assert.rejects(runGenerationGuards(params),/different subject/);
    verdict={evaluated:true,verdict:'not_valid',offSubject:false};
    await assert.rejects(runGenerationGuards(params),/not readable/);
    verdict={evaluated:false,verdict:'relevant',offSubject:false};
    await assert.rejects(runGenerationGuards(params),/Low embedding similarity/);
    tier=1;
    await assert.rejects(runGenerationGuards(params),/Low embedding similarity/);
  } finally {
    for(const [p,original] of originals){if(original)require.cache[p]=original;else delete require.cache[p];}
  }
});
