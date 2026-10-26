const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveIntent } = require('../src/modules/ai/generation/intent-resolver');
const structure = {
  variables: [{ name: 'renamed_text', semantic: { id: 'text-id', confirmed: true, role: 'generic' } }],
  loops: [{ name: 'renamed_table', valueSource: 'calendar', aiConfig: { enabled: true }, fields: [
    { name: 'slot', valueSource: 'calendar' }, { name: 'authored', valueSource: 'user' },
  ] }],
};
function resolve(contents) { return resolveIntent({ instruction: 'Generate the selected sections.', includeKeys: ['renamed_text','renamed_table'], currentContents: contents, structure }); }
for (const blank of ['', '<p></p>', '<p><br></p>', '<ul><li></li></ul>']) {
  test(`empty editor markup and managed scaffolding remain fresh: ${blank}`, () => {
    const intent = resolve({ renamed_text: blank, renamed_table: [{ _rowId: 'stable', _sdgIds: '[]', slot: 'Provided calendar slot', authored: '' }] });
    assert.equal(intent.isEmptySection, true);
    assert.equal(intent.operation, 'REGENERATE');
    assert.equal(intent.authorization, null);
  });
}
test('authored content in any selected table cell requires a preservation proposal', () => {
  const intent = resolve({ renamed_text: '', renamed_table: [{ slot: 'Provided calendar slot', authored: 'Existing assessment.' }] });
  assert.equal(intent.isEmptySection, false);
  assert.equal(intent.authorization.mode, 'semantic_update');
});
test('an authored scalar or existing table structure is not an empty editor', () => {
  for (const value of ['Existing paragraph.', '<table><tr><td></td></tr></table>']) {
    assert.equal(resolve({ renamed_text: value, renamed_table: [] }).isEmptySection, false);
  }
});

const { getSyllabusPrompt } = require('../src/modules/ai/llm/prompts');
function prompt(contents, instruction = 'Generate the selected sections.', extra = {}) {
  return getSyllabusPrompt({
    curriculumContext: { weeks: 17, programs: [], onsitePct: 70, offsitePct: 30 },
    courseTitle: 'Computing', courseDescription: 'Computing concepts and applications.',
    instruction, includeKeys: ['renamed_table'], currentContents: contents,
    structure, contextSections: {}, selectedPO: [], lockedFields: {},
    ...extra,
  });
}
test('fresh chunk prompts do not freeze empty scaffold row counts', () => {
  const output = prompt({ renamed_table: [{ _rowId: 'stable', slot: 'Provided calendar slot', authored: '' }] });
  assert.doesNotMatch(output, /REWRITE TASK|keep the same number of rows/);
  assert.match(output, /FRESH GENERATION TASK/);
  assert.doesNotMatch(output, /"renamed_table":\[/);
});
test('populated edits retain the existing row-preservation prompt', () => {
  const output = prompt({ renamed_table: [{ slot: 'Provided calendar slot', authored: 'Existing topic.' }] }, 'Rewrite the topic clearly.');
  assert.match(output, /REWRITE TASK/);
  assert.match(output, /keep the same number of rows/);
  assert.doesNotMatch(output, /FRESH GENERATION TASK/);
});
test('fresh chunk keeps other generated sections as context', () => {
  const output = prompt({ renamed_text: 'Confirmed course outcome.', renamed_table: [{ authored: '' }] });
  assert.match(output, /Confirmed course outcome\./);
  assert.doesNotMatch(output, /REWRITE TASK/);
});
test('partial grading content receives an explicit completion instruction', () => {
  const output = prompt({ renamed_table: [] }, 'Fill the missing grading descriptions.', {
    partialContentKeys: ['grading_system'],
  });
  assert.match(output, /PARTIAL CONTENT/);
  assert.match(output, /combined grading criterion/);
  assert.match(output, /grading_system/);
});

test('an empty request without a custom instruction does not become an edit', () => {
  assert.doesNotMatch(prompt({ renamed_table: [{ authored: '' }] }, ''), /REWRITE TASK/);
});

test('chunk prompts carry the ported alignment, authoring-contract, and self-check rules', () => {
  const { getRevisionPrompt } = require('../src/modules/ai/llm/prompts');
  const args = {
    curriculumContext: { weeks: 17, programs: [], onsitePct: 70, offsitePct: 30 },
    courseTitle: 'Computing', courseDescription: 'Computing concepts and applications.',
    instruction: '', includeKeys: ['renamed_table'], currentContents: { renamed_table: [{ authored: '' }] },
    structure, contextSections: {}, selectedPO: [], lockedFields: {},
  };
  for (const output of [getSyllabusPrompt(args), getRevisionPrompt({ ...args, oldSyllabusContents: null })]) {
    assert.match(output, /never the outcome statement restated/);
    assert.match(output, /Sequence teaching and practice before the assessment/);
    assert.match(output, /AUTHORING CONTRACT \(STRICT\)/);
    assert.match(output, /stays byte-identical/);
    assert.match(output, /SELF-CHECK BEFORE RETURNING/);
  }
});

// Document case (no UI selection): draft creation seeds grading weights and
// calendar rows on every fresh syllabus; that policy scaffolding must not make
// the document look authored and reroute a preference prompt to revision.
const docStructure = {
  variables: [{ name: 'notes', semantic: { id: 'n1', confirmed: true, role: 'generic' } }],
  loops: [
    { name: 'grading_system', valueSource: 'grading', aiConfig: { enabled: true }, fields: [
      { name: 'criteria' }, { name: 'percentage' },
    ] },
    { name: 'learning_plan', aiConfig: { enabled: true }, fields: [{ name: 'topic' }] },
  ],
};
function resolveDoc(contents, instruction = 'Project-based weeks, emphasize networking labs.') {
  return resolveIntent({ instruction, includeKeys: undefined, currentContents: contents, structure: docStructure });
}
test('seeded policy tables keep a fresh document fresh for an instructed full generation', () => {
  const intent = resolveDoc({ notes: '', learning_plan: [{ _rowId: 'r', topic: '' }],
    grading_system: [{ criteria: '<strong>Class Standing</strong>', percentage: '<p>40%</p>' }] });
  assert.equal(intent.isEmptySection, true);
  assert.equal(intent.operation, 'REGENERATE');
  assert.equal(intent.authorization, null);
});
test('instructor-typed content makes the document authored even with the same seeded scaffolding', () => {
  const intent = resolveDoc({ notes: 'Weeks cover subnetting.', learning_plan: [{ topic: '' }],
    grading_system: [{ criteria: 'Class Standing', percentage: '40%' }] });
  assert.equal(intent.isEmptySection, false);
  assert.equal(intent.operation, 'REFINE');
});
