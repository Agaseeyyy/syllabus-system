const test = require("node:test");
const assert = require("node:assert/strict");
const { mapDocumentSdgs, resolveTopicSdgs } = require("../src/modules/sdg");
const { buildZodSchema, buildGeminiResponseSchema, coerceAiStringsFromStructure } = require("../src/modules/templates");
const { TOPIC_SDG_MAPPING, TOPIC_SDG_IDS, readSdgMapping } = require("@syllabus-system/shared");

const structure = { variables: [], loops: [{ name: "opaque_rows", semantic: { id: "loop-id", role: "learning_plan" },
  fields: [{ name: "opaque_content", semantic: { id: "field-id", role: "learning_content" } }], minRows: 1 }] };

test("semantic source ranges replace an unfamiliar annotation while preserving surrounding styled prose", async () => {
  const original = '<p style="text-align:left"><strong>Research ethics</strong></p><p><em>Metas mundiales:</em><br>Educación de calidad</p><p>Keep this assessment note.</p>';
  const source = { opaque_rows: [{ opaque_content: original }] };
  const result = await mapDocumentSdgs(source, structure, { callModel: async fields => {
    assert.equal(fields[0].role, "learning_content");
    return { fields: [{ id: fields[0].id, status: "mapped", reason: "Explicit translated goal annotation", ids: ["SDG4"],
      ranges: fields[0].nodes.filter(node => ["Metas mundiales:", "Educación de calidad"].includes(node.text))
        .map(node => ({ nodeId: node.id, start: 0, text: node.text })) }] };
  } });
  const row = result.contents.opaque_rows[0];
  assert.equal(source.opaque_rows[0].opaque_content, original);
  assert.equal(row[TOPIC_SDG_IDS], '["SDG4"]');
  assert.equal(readSdgMapping(row[TOPIC_SDG_MAPPING]).content, row.opaque_content);
  assert.match(row.opaque_content, /<p style="text-align:left"><strong>Research ethics<\/strong><\/p>/);
  assert.match(row.opaque_content, /Keep this assessment note/);
  assert.equal(row.opaque_content.includes("Metas mundiales"), false);
  assert.equal(row.opaque_content.split("data-sdg-focus").length - 1, 1);
  assert.doesNotThrow(() => resolveTopicSdgs(result.contents, structure, ["SDG4"]));
  assert.throws(() => resolveTopicSdgs(result.contents, structure, ["SDG9"]), /must belong/);
});

test("structured generation provides validated IDs and needs no semantic parser call", async () => {
  const schema = buildZodSchema(structure, { mode: "full", lockedFields: {} });
  const options = { mode: "full", lockedFields: {} };
  const responseSchema = buildGeminiResponseSchema(structure, options);
  assert.equal(responseSchema.properties.opaque_rows.items.properties[TOPIC_SDG_IDS].type, "string");
  const normalized = coerceAiStringsFromStructure({ opaque_rows: [{ opaque_content: "<p>Research ethics</p>", [TOPIC_SDG_IDS]: '["SDG4"]' }] }, structure, options);
  const generated = schema.parse(normalized);
  const mapped = await mapDocumentSdgs(generated, structure, { structured: true,
    callModel: async () => { throw new Error("Structured IDs must not trigger another model call"); } });
  assert.match(mapped.contents.opaque_rows[0].opaque_content, /\(4\) Quality Education/);
  const unchanged = await mapDocumentSdgs(mapped.contents, structure, {
    callModel: async () => { throw new Error("Persisted mappings must be reused"); } });
  assert.deepEqual(unchanged.contents, mapped.contents);
});

test("ambiguous annotation boundaries leave original text and selections unchanged", async () => {
  const source = { opaque_rows: [{ opaque_content: "Possibly a goal or a learning objective", [TOPIC_SDG_IDS]: '[]' }] };
  const result = await mapDocumentSdgs(source, structure, { callModel: async fields => ({ fields: [{
    id: fields[0].id, status: "review", ids: [], ranges: [], reason: "The goal boundary is ambiguous.",
  }] }) });
  assert.equal(result.contents.opaque_rows[0].opaque_content, source.opaque_rows[0].opaque_content);
  assert.equal(result.contents.opaque_rows[0][TOPIC_SDG_IDS], source.opaque_rows[0][TOPIC_SDG_IDS]);
  assert.equal(readSdgMapping(result.contents.opaque_rows[0][TOPIC_SDG_MAPPING]).status, "review");
  assert.equal(result.issues.length, 1);
});

for (const failure of ["wrong node", "wrong substring", "overlap", "unknown catalog ID", "missing field"]) {
  test(`invalid mapping ${failure} cannot rewrite the source`, async () => {
    const source = { opaque_rows: [{ opaque_content: "SDG 4" }] };
    await assert.rejects(mapDocumentSdgs(source, structure, { callModel: async fields => {
      const range = { nodeId: fields[0].nodes[0].id, start: 0, text: "SDG 4" };
      if (failure === "wrong node") range.nodeId = "nonexistent";
      if (failure === "wrong substring") range.text = "invented";
      return { fields: failure === "missing field" ? [] : [{ id: fields[0].id, status: "mapped", reason: "Goal",
        ids: [failure === "unknown catalog ID" ? "SDG99" : "SDG4"],
        ranges: failure === "overlap" ? [range, range] : [range] }] };
    } }));
    assert.equal(source.opaque_rows[0].opaque_content, "SDG 4");
  });
}

test("negative mappings avoid repeated calls but a changed source needs new interpretation", async () => {
  let calls = 0;
  const callModel = async fields => {
    calls++;
    return { fields: fields.map(field => ({ id: field.id, status: "none", ids: [], ranges: [], reason: "No explicit goal" })) };
  };
  const result = await mapDocumentSdgs({ opaque_rows: [{ opaque_content: "Research" }] }, structure, { callModel });
  await mapDocumentSdgs(result.contents, structure, { callModel });
  assert.equal(calls, 1);
  result.contents.opaque_rows[0].opaque_content = "Revised research";
  await mapDocumentSdgs(result.contents, structure, { callModel });
  assert.equal(calls, 2);
});

test("exact unique quotes locate spans without model-computed character offsets", async () => {
  const result = await mapDocumentSdgs({ opaque_rows: [{ opaque_content: '<p>Research. SDG 4. Keep this note.</p>' }] }, structure,
    { callModel: async fields => ({ fields: [{ id: fields[0].id, status: "mapped", reason: "Explicit code", ids: ["SDG4"],
      ranges: [{ nodeId: fields[0].nodes[0].id, text: "SDG 4." }] }] }) });
  assert.ok(result.contents.opaque_rows[0].opaque_content.includes("Research.  Keep this note."));
  await assert.rejects(mapDocumentSdgs({ opaque_rows: [{ opaque_content: "SDG 4 and SDG 4" }] }, structure,
    { callModel: async fields => ({ fields: [{ id: fields[0].id, status: "mapped", reason: "Ambiguous duplicate", ids: ["SDG4"],
      ranges: [{ nodeId: fields[0].nodes[0].id, text: "SDG 4" }] }] }) }), /invalid SDG source range/);
});

test("fresh generated SDG metadata keeps JSON arrays through string coercion", async () => {
  const options = { mode: "full", lockedFields: {} };
  for (const value of [undefined, null, "", [], "[]", ["SDG4", "SDG9"]]) {
    const input = { opaque_rows: [{ opaque_content: "Research ethics", [TOPIC_SDG_IDS]: value }] };
    const generated = coerceAiStringsFromStructure(input, structure, options);
    const expected = Array.isArray(value) ? JSON.stringify(value) : "[]";
    assert.equal(generated.opaque_rows[0][TOPIC_SDG_IDS], expected);
    const mapped = await mapDocumentSdgs(generated, structure, { structured: true,
      callModel: async () => { throw new Error("Structured IDs must not trigger inference"); } });
    assert.doesNotThrow(() => resolveTopicSdgs(mapped.contents, structure, ["SDG4", "SDG9"]));
  }
  const invalid = coerceAiStringsFromStructure({ opaque_rows: [{ opaque_content: "Topic", [TOPIC_SDG_IDS]: '["SDG99"]' }] }, structure, options);
  assert.throws(() => resolveTopicSdgs(invalid, structure, ["SDG4"]), /official catalog/);
});
