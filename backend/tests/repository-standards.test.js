const test = require("node:test");
const assert = require("node:assert/strict");
const modelPath = require.resolve("../src/shared/lib/llm-client");
const model = require(modelPath);
require.cache[modelPath].exports = { ...model, getDatabaseConfiguredModel: async () => ({}) };
const { prepareRepositoryStandards } = require("../src/modules/syllabus/utils/repository-standards");
require.cache[modelPath].exports = model;
const context = { outcomes: [{ id: "a", text: "Outcome a", indicators: [] }], choiceCatalogs: [] };
async function withResponses(responses, callback) {
  const aiPath = require.resolve("ai");
  const original = require(aiPath);
  require.cache[aiPath].exports = { ...original, generateText: async options => {
    const next = responses.shift();
    assert.ok(next, "Unexpected model call");
    return { text: JSON.stringify(typeof next === "function" ? next(options) : next), finishReason: "stop" };
  } };
  require.cache[aiPath].exports.streamText = require.cache[aiPath].exports.generateText;
  try { await callback(); assert.equal(responses.length, 0); }
  finally { require.cache[aiPath].exports = original; }
}

test("repository import maps renamed fields with repeated bindings using source references", async () => {
  const source = { id: "approved", template: { structure: { variables: [
    { name: "cover", binding: "course_title", source: { blockId: "p1" } },
    { name: "course_name", binding: "course_title", source: { cellIndex: 2 } },
  ] } }, contents: { cover: "<p><strong>Computing</strong></p>", course_name: "Computing" } };
  const destination = { variables: [
    { name: "heading", binding: "course_title", valueSource: "course" },
    { name: "catalog_title", binding: "course_title", valueSource: "course", source: { cellIndex: 2 } },
  ], loops: [] };
  const before = structuredClone(source);
  await withResponses([options => {
    assert.ok(options.prompt.includes("course_name"));
    assert.ok(options.prompt.includes('data-import-block-id="repository_1"'));
    return { _sourceBlocks: { heading: ["repository_0"], catalog_title: ["repository_1"] }, _unmapped: [] };
  }], async () => {
    const result = await prepareRepositoryStandards(source, destination, context);
    assert.equal(result.contents.heading, source.contents.cover);
    assert.equal(result.contents.catalog_title, "Computing");
    assert.deepEqual(result.contents._importMeta.unmapped, []);
    assert.deepEqual(source, before);
  });
});

test("identical repository structures copy rich content without mapping or mutating the source", async () => {
  const structure = { variables: [{ name: "notes", valueSource: "user" }], loops: [{ name: "topics", fields: [{ name: "topic" }] }] };
  const source = { id: "approved", template: { structure }, contents: {
    notes: "<p><strong>Preserve</strong> wording</p>", topics: [{ topic: "<p>Networks</p>", _rowId: "row-1" }], _revisionMeta: { instruction: "old" },
  } };
  const before = structuredClone(source);
  await withResponses([], async () => {
    const result = await prepareRepositoryStandards(source, structuredClone(structure), context);
    assert.equal(result.contents.notes, source.contents.notes);
    assert.deepEqual(result.contents.topics, source.contents.topics);
    assert.equal(result.contents._revisionMeta, undefined);
    result.contents.topics[0].topic = "Changed copy";
    assert.deepEqual(source, before);
  });
});

test("a same-name field with a changed binding still requires semantic mapping", async () => {
  const source = { id: "approved", template: { structure: { variables: [{ name: "notes", binding: "course_title" }], loops: [] } }, contents: { notes: "Computing" } };
  await withResponses([{ notes: "Mapped context", _unmapped: [] }], async () => {
    const result = await prepareRepositoryStandards(source, { variables: [{ name: "notes", binding: "course_description" }], loops: [] }, context);
    assert.equal(result.contents.notes, "Mapped context");
  });
});

test("repository mapping retries one transient timeout before succeeding", async () => {
  const aiPath = require.resolve("ai");
  const original = require(aiPath);
  let calls = 0;
  require.cache[aiPath].exports = { ...original, generateText: async options => {
    assert.equal(options.maxRetries, 0);
    if (++calls === 1) throw new Error("LLM TTFB timeout: no response received");
    return { text: JSON.stringify({ notes: "Recovered", _unmapped: [] }), finishReason: "stop" };
  } };
  require.cache[aiPath].exports.streamText = require.cache[aiPath].exports.generateText;
  require.cache[aiPath].exports.generateText = async () => { throw new Error("Repository mappings must use streaming"); };
  try {
    const result = await prepareRepositoryStandards({ id: "approved", template: { structure: { variables: [{ name: "old" }] } }, contents: { old: "Original" } }, { variables: [{ name: "notes" }], loops: [] }, context);
    assert.equal(result.contents.notes, "Recovered");
    assert.equal(calls, 2);
  } finally { require.cache[aiPath].exports = original; }
});

test("exhausted mapping timeouts return a safe service error without a draft", async () => {
  const aiPath = require.resolve("ai");
  const original = require(aiPath);
  let calls = 0;
  require.cache[aiPath].exports = { ...original, generateText: async () => { calls++; throw new Error("LLM TTFB timeout"); } };
  require.cache[aiPath].exports.streamText = require.cache[aiPath].exports.generateText;
  try {
    await assert.rejects(prepareRepositoryStandards({ id: "approved", template: { structure: { variables: [{ name: "old" }] } }, contents: { old: "Original" } }, { variables: [{ name: "notes" }], loops: [] }, context), error => {
      assert.equal(error.status, 503);
      assert.equal(error.expose, true);
      assert.ok(error.message.includes("No revision draft was created"));
      return true;
    });
    assert.equal(calls, 2);
  } finally { require.cache[aiPath].exports = original; }
});

test("repository table cells retain HTML and PO rows use import catalog associations", async () => {
  const source = { id: "approved", template: { structure: { variables: [], loops: [{ name: "old_table", fields: [
    { name: "old_po", binding: "program_outcomes" }, { name: "note" },
  ] }] } }, contents: { old_table: [{ old_po: "Outcome a", note: "<p><em>Keep this</em></p>", _rowId: "private-row" }] } };
  const destination = { variables: [], loops: [{ name: "matrix", fields: [
    { name: "outcome", binding: "program_outcomes", valueSource: "program", locked: true },
    { name: "activity", valueSource: "user" },
  ] }] };
  await withResponses([options => {
    assert.equal(options.prompt.includes("private-row"), false);
    return { matrix: [{ outcome: { sourceCell: "repository_table_0_0_0" }, activity: { sourceCell: "repository_table_0_0_1" } }] };
  }, { selectedProgramOutcomeIds: ["a"], outcomeMatches: [{ evidenceIndex: 0, catalogId: "a" }], choiceSelections: {} }], async () => {
    const result = await prepareRepositoryStandards(source, destination, context);
    assert.equal(result.contents.matrix[0].activity, "<p><em>Keep this</em></p>");
    assert.deepEqual(result.importedRowIdentities, { matrix: ["a"] });
    assert.deepEqual(result.selectedProgramOutcomeIds, ["a"]);
  });
});

test("stacked repository outcomes populate separate managed PO and PI rows without losing course content", async () => {
  const source = { id: "approved", template: { structure: { variables: [], loops: [{ name: "framework", outcomeLayout: "stacked_cell", fields: [
    { name: "po", binding: "program_outcomes" }, { name: "pi", binding: "program_indicators" }, { name: "co", binding: "course_outcomes" },
  ] }] } }, contents: { framework: [{
    po: "<p><strong>PO1:</strong> Outcome a</p><p><strong>PO2:</strong> Outcome b</p>",
    pi: "<p>Old indicator a</p><p>Old indicator b</p>", co: "<p><em>Keep the course outcome</em></p>",
  }] } };
  const destination = { variables: [{ name: "course_outcomes", binding: "course_outcomes", valueSource: "user" }], loops: [{ name: "matrix", fields: [
    { name: "outcome", binding: "program_outcomes", valueSource: "program", locked: true },
    { name: "indicator", binding: "program_indicators", valueSource: "program", locked: true },
  ] }] };
  const catalogs = { ...context, programId: "program", revision: "current", readiness: [], outcomes: [
    { id: "a", text: "Outcome a", indicators: [{ id: "pi-a", text: "Current indicator a" }] },
    { id: "b", text: "Outcome b", indicators: [{ id: "pi-b", text: "Current indicator b" }] },
  ] };
  const before = structuredClone(source);
  await withResponses([{
    _sourceBlocks: { course_outcomes: ["repository_table_0_0_2"] },
    matrix: [{ outcome: { sourceCell: "repository_table_0_0_0" }, indicator: { sourceCell: "repository_table_0_0_1" } }],
  }, { selectedProgramOutcomeIds: ["a", "b"], choiceSelections: {},
    outcomeMatches: [{ evidenceIndex: 0, catalogId: "a" }, { evidenceIndex: 1, catalogId: "b" }],
  }], async () => {
    const result = await prepareRepositoryStandards(source, destination, catalogs);
    assert.deepEqual(result.contents._importMeta.selectionEvidence.outcomes, ["PO1: Outcome a", "PO2: Outcome b"]);
    assert.deepEqual(result.selectedProgramOutcomeIds, ["a", "b"]);
    assert.deepEqual(result.importedRowIdentities, {});
    const { resolveStandardFields } = require("../src/modules/settings/standard-fields");
    const resolved = resolveStandardFields({ contents: result.contents, structure: destination, context: catalogs,
      selectedIds: result.selectedProgramOutcomeIds, importedRowIdentities: result.importedRowIdentities });
    assert.equal(resolved.contents.matrix.length, 2);
    assert.match(resolved.contents.matrix[0].outcome, /Outcome a/);
    assert.match(resolved.contents.matrix[0].indicator, /Current indicator a/);
    assert.match(resolved.contents.matrix[1].outcome, /Outcome b/);
    assert.match(resolved.contents.matrix[1].indicator, /Current indicator b/);
    assert.equal(resolved.contents.course_outcomes, source.contents.framework[0].co);
    assert.deepEqual(source, before);
  });
});

test("combined repository POs do not duplicate an adjacent authored cell across catalog rows", async () => {
  const source = { id: "approved", template: { structure: { variables: [], loops: [{ name: "old", fields: [
    { name: "po", binding: "program_outcomes" }, { name: "note" },
  ] }] } }, contents: { old: [{ po: "<p>PO1: Outcome a</p><p>PO2: Outcome b</p>", note: "<p>Belongs to one row</p>" }] } };
  const destination = { variables: [], loops: [{ name: "matrix", fields: [
    { name: "po", binding: "program_outcomes", valueSource: "program", locked: true },
    { name: "note", valueSource: "user" },
  ] }] };
  await withResponses([{ matrix: [{ po: { sourceCell: "repository_table_0_0_0" }, note: { sourceCell: "repository_table_0_0_1" } }] },
    { selectedProgramOutcomeIds: ["a", "b"], choiceSelections: {},
      outcomeMatches: [{ evidenceIndex: 0, catalogId: "a" }, { evidenceIndex: 1, catalogId: "b" }],
    }], async () => {
    await assert.rejects(prepareRepositoryStandards(source, destination, { ...context, outcomes: [
      { id: "a", text: "Outcome a" }, { id: "b", text: "Outcome b" },
    ] }), /Could not match imported outcomes/);
  });
});

test("unmapped repository content is recorded for review", async () => {
  const source = { id: "approved", template: { structure: { variables: [{ name: "extra" }], loops: [] } }, contents: { extra: "Keep the unsupported note" } };
  const note = { heading: "Extra note", excerpt: "Keep the unsupported note" };
  await withResponses([{ _unmapped: [note] }], async () => {
    const result = await prepareRepositoryStandards(source, { variables: [], loops: [] }, context);
    assert.deepEqual(result.contents._importMeta.unmapped, [note]);
    assert.equal(result.contents._importMeta.sourceRepositoryId, "approved");
  });
});

test("invalid source references reject repository mapping", async () => {
  const source = { id: "approved", template: { structure: { variables: [], loops: [{ name: "old", fields: [{ name: "text" }] }] } }, contents: { old: [{ text: "Keep" }] } };
  await withResponses([{ table: [{ cell: { sourceBlocks: ["missing-source"] } }] }], async () => {
    await assert.rejects(prepareRepositoryStandards(source, { variables: [], loops: [{ name: "table", fields: [{ name: "cell" }] }] }, context), /invalid source paragraph/);
  });
});

test("PO and PI codes stay bold in scalar and stacked values", () => {
  const { resolveStandardFields } = require("../src/modules/settings/standard-fields");
  const structure = { variables: [{ name: "scalar", binding: "program_outcomes", valueSource: "program" }], loops: [
    { name: "outcomes", outcomeLayout: "stacked_cell", fields: [
      { name: "po", binding: "program_outcomes", valueSource: "program", locked: true },
      { name: "pi", binding: "program_indicators", valueSource: "program", locked: true },
    ] },
  ] };
  const context = { programId: "program", revision: "current", readiness: [], choiceCatalogs: [], signatories: {},
    grading: { classStanding: 50, examination: 30, project: 20 },
    outcomes: [{ id: "a", text: "Use <tools> & evidence", indicators: [{ id: "pi-a", text: "Explain <results> & limitations" }] }] };
  const result = resolveStandardFields({ contents: {}, structure, context, selectedIds: ["a"] });
  assert.equal(result.contents.scalar, "<p><strong>PO1:</strong> Use &lt;tools&gt; &amp; evidence</p>");
  assert.equal(result.contents.outcomes[0].pi, "<p><strong>PI1:</strong> Explain &lt;results&gt; &amp; limitations</p>");
});
