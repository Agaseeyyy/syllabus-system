const test = require("node:test");
const assert = require("node:assert/strict");
const { mapDocumentSdgs, resolveTopicSdgs } = require("../src/modules/sdg");
const { buildZodSchema, buildGeminiResponseSchema, coerceAiStringsFromStructure } = require("../src/modules/templates");
const { TOPIC_SDG_MAPPING, TOPIC_SDG_IDS, readSdgMapping, sameSdgMappingContent } = require("@syllabus-system/shared");
const { sanitizeMapped, applyStoredDefaultsToContents } = require("../src/modules/syllabus/import/mapper");

const structure = { variables: [], loops: [{ name: "opaque_rows", semantic: { id: "loop-id", role: "learning_plan", confirmed: true },
  fields: [{ name: "opaque_content", semantic: { id: "field-id", role: "learning_content", confirmed: true } }], minRows: 1 }] };

test("invalid generated SDG IDs identify the section and row without exposing content", () => {
  assert.throws(() => resolveTopicSdgs({ opaque_rows: [{ opaque_content: "private topic", _sdgIds: "not-json" }] }, structure, ["SDG4"], "test"),
    error => /opaque_rows, row 1, field _sdgIds/.test(error.message) && !error.message.includes("private topic"));
});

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

test("providers may omit empty ranges for fields with no explicit SDG annotation", async () => {
  const original = '<p><strong>Research methods</strong>: preserve this text.</p>';
  const source = { opaque_rows: [{ opaque_content: original }] };
  const result = await mapDocumentSdgs(source, structure, { callModel: async fields => ({ fields: [{
    id: fields[0].id, status: "none", ids: [], reason: "No explicit SDG annotation.",
  }] }) });
  assert.equal(result.contents.opaque_rows[0].opaque_content, original);
  assert.equal(result.contents.opaque_rows[0][TOPIC_SDG_IDS], '[]');
  assert.equal(readSdgMapping(result.contents.opaque_rows[0][TOPIC_SDG_MAPPING]).status, "none");
  assert.equal(result.issues.length, 0);
  assert.equal(source.opaque_rows[0].opaque_content, original);
});

test("providers may omit empty ranges when an annotation needs review", async () => {
  const original = "Goal reference with ambiguous wording";
  const result = await mapDocumentSdgs({ opaque_rows: [{ opaque_content: original }] }, structure, {
    callModel: async fields => ({ fields: [{ id: fields[0].id, status: "review", ids: [], reason: "Needs review." }] }),
  });
  assert.equal(result.contents.opaque_rows[0].opaque_content, original);
  assert.equal(readSdgMapping(result.contents.opaque_rows[0][TOPIC_SDG_MAPPING]).status, "review");
  assert.deepEqual(result.issues, ["Needs review."]);
});

test("mapped goals without source ranges remain invalid and cannot change source content", async () => {
  const source = { opaque_rows: [{ opaque_content: "SDG 4" }] };
  await assert.rejects(mapDocumentSdgs(source, structure, {
    callModel: async fields => ({ fields: [{ id: fields[0].id, status: "mapped", ids: ["SDG4"], reason: "Explicit goal." }] }),
  }), /inconsistent SDG evidence/);
  assert.deepEqual(source, { opaque_rows: [{ opaque_content: "SDG 4" }] });
});

for (const value of [undefined, null]) {
  test(`empty IDs and ranges may be ${String(value)} for a negative mapping`, async () => {
    const original = "Ordinary topic with no explicit annotation";
    const result = await mapDocumentSdgs({ opaque_rows: [{ opaque_content: original }] }, structure, {
      callModel: async fields => ({ fields: [{ id: fields[0].id, status: "none", ids: value,
        ranges: value, reason: "No annotation." }] }),
    });
    assert.equal(result.contents.opaque_rows[0].opaque_content, original);
    assert.equal(result.contents.opaque_rows[0][TOPIC_SDG_IDS], '[]');
    await assert.rejects(mapDocumentSdgs({ opaque_rows: [{ opaque_content: "SDG 4" }] }, structure, {
      callModel: async fields => ({ fields: [{ id: fields[0].id, status: "mapped", ids: value,
        ranges: [{ nodeId: fields[0].nodes[0].id, text: "SDG 4" }], reason: "Explicit annotation." }] }),
    }), /inconsistent SDG evidence/);
  });
}

test("incorrect ID types cannot silently become an empty selection", async () => {
  await assert.rejects(mapDocumentSdgs({ opaque_rows: [{ opaque_content: "SDG 4" }] }, structure, {
    callModel: async fields => ({ fields: [{ id: fields[0].id, status: "none", ids: "SDG4", reason: "Invalid list." }] }),
  }));
});

test("optional explanations cannot invalidate otherwise valid mapping evidence", async () => {
  for (const reason of [undefined, null, 0, false, {}, [], "Explanation. ".repeat(100)]) {
    for (const status of ["mapped", "none", "review"]) {
      const source = { opaque_rows: [{ opaque_content: status === "none" ? "Research methods" : "SDG 4" }] };
      const result = await mapDocumentSdgs(source, structure, { callModel: async fields => ({ fields: [{
        id: fields[0].id, status, reason,
        ...(status === "mapped" ? { ids: ["SDG4"], ranges: [{ nodeId: fields[0].nodes[0].id, text: "SDG 4" }] } : {}),
      }] }) });
      const row = result.contents.opaque_rows[0];
      const mapping = readSdgMapping(row[TOPIC_SDG_MAPPING]);
      assert.equal(mapping.status, status);
      if (status === "mapped") {
        assert.deepEqual(mapping.ids, ["SDG4"]);
        assert.equal(row[TOPIC_SDG_IDS], '["SDG4"]');
        assert.match(row.opaque_content, /\(4\) Quality Education/);
      } else {
        assert.equal(row.opaque_content, source.opaque_rows[0].opaque_content);
      }
      if (status === "review") {
        assert.equal(result.issues.length, 1);
        assert.ok(mapping.reason.length > 0 && mapping.reason.length <= 500);
      }
    }
  }
});

test("the reported eight-field response with seven missing reasons is accepted", async () => {
  const source = { opaque_rows: Array.from({ length: 8 }, (_, index) => ({
    opaque_content: index === 0 ? "SDG 4" : `Research topic ${index}`,
  })) };
  const result = await mapDocumentSdgs(source, structure, { callModel: async fields => ({ fields: fields.map((field, index) =>
    index === 0 ? { id: field.id, status: "mapped", ids: ["SDG4"], reason: "Explicit goal.",
      ranges: [{ nodeId: field.nodes[0].id, text: "SDG 4" }] }
      : { id: field.id, status: "none" }) }) });
  assert.equal(result.mappings.length, 8);
  assert.equal(result.contents.opaque_rows[0][TOPIC_SDG_IDS], '["SDG4"]');
  assert.deepEqual(result.contents.opaque_rows.slice(1).map(row => row.opaque_content),
    source.opaque_rows.slice(1).map(row => row.opaque_content));
});

for (const missing of ["id", "status"]) {
  test(`missing essential ${missing} still rejects the response`, async () => {
    const source = { opaque_rows: [{ opaque_content: "SDG 4" }] };
    await assert.rejects(mapDocumentSdgs(source, structure, { callModel: async fields => {
      const mapping = { id: fields[0].id, status: "mapped", ids: ["SDG4"],
        ranges: [{ nodeId: fields[0].nodes[0].id, text: "SDG 4" }] };
      delete mapping[missing];
      return { fields: [mapping] };
    } }));
    assert.deepEqual(source, { opaque_rows: [{ opaque_content: "SDG 4" }] });
  });
}

test("analysis mappings survive draft-creation sanitization without another model call", async () => {
  const { COURSE_SDG_MAPPING } = require("@syllabus-system/shared");
  const importStructure = { ...structure, variables: [{ name: "course_goals", binding: "sdg_focus", valueSource: "choice" }] };
  const analyzed = await mapDocumentSdgs({ course_goals: "SDG 4", opaque_rows: [
    { opaque_content: '<p><strong>Research ethics</strong></p><p>SDG 4</p>' },
    { opaque_content: '<p>No goal annotation in this topic.</p>' },
  ] }, importStructure, { callModel: async fields => ({ fields: fields.map(field => {
    const range = field.nodes.find(node => node.text === "SDG 4");
    return range ? { id: field.id, status: "mapped", ids: ["SDG4"], reason: "Explicit goal.",
      ranges: [{ nodeId: range.id, text: range.text }] }
      : { id: field.id, status: "none", reason: "No goal annotation." };
  }) }) });
  const sanitized = await sanitizeMapped(analyzed.contents, importStructure);
  const stored = applyStoredDefaultsToContents(sanitized, importStructure, {});
  const created = await mapDocumentSdgs(stored, importStructure, {
    callModel: async () => { throw new Error("Unchanged analyzed fields must not be mapped twice."); },
  });
  assert.deepEqual(created.courseIds, ["SDG4"]);
  assert.equal(created.mappings.length, 0);
  assert.equal(readSdgMapping(created.contents[COURSE_SDG_MAPPING]).status, "mapped");
  assert.deepEqual(created.contents.opaque_rows.map(row => row[TOPIC_SDG_IDS]), ['["SDG4"]', '[]']);
  assert.equal(created.contents.opaque_rows[0].opaque_content.split('data-sdg-focus="true"').length - 1, 1);
  assert.match(created.contents.opaque_rows[0].opaque_content, /<strong>Research ethics<\/strong>/);
  assert.doesNotThrow(() => resolveTopicSdgs(created.contents, importStructure, ["SDG4"]));
});

test("sanitization invalidates stale mappings when the actual content has changed", async () => {
  const source = { opaque_rows: [{ opaque_content: "Changed content. SDG 9", [TOPIC_SDG_MAPPING]: JSON.stringify({
    version: 1, content: "Original content. SDG 4", status: "mapped", ids: ["SDG4"],
  }), [TOPIC_SDG_IDS]: '["SDG4"]' }] };
  const sanitized = await sanitizeMapped(source, structure);
  assert.equal(sanitized.opaque_rows[0][TOPIC_SDG_MAPPING], undefined);
  assert.equal(sanitized.opaque_rows[0][TOPIC_SDG_IDS], undefined);
  let calls = 0;
  const result = await mapDocumentSdgs(sanitized, structure, { callModel: async fields => {
    calls++;
    return { fields: [{ id: fields[0].id, status: "mapped", ids: ["SDG9"], reason: "Changed explicit goal.",
      ranges: [{ nodeId: fields[0].nodes[0].id, text: "SDG 9" }] }] };
  } });
  assert.equal(calls, 1);
  assert.equal(result.contents.opaque_rows[0][TOPIC_SDG_IDS], '["SDG9"]');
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

test("a stored SDG snapshot keeps the visible text and drops the highlight markup around it", async () => {
  // Production order: map SDGs first, then the annotation pass wraps words in
  // <span data-annotation>. A later mapping pass used to copy those wrappers into
  // _sdgMapping.content, so the snapshot held a second, escaped copy of the row.
  const annotated = '<p>Research ethics</p><p><span data-annotation="gad">Gender-responsive</span> sampling</p>';
  let calls = 0;
  const callModel = async fields => {
    calls++;
    return { fields: fields.map(field => ({ id: field.id, status: "none", ids: [], ranges: [] })) };
  };
  const result = await mapDocumentSdgs({ opaque_rows: [{ opaque_content: annotated, _sdgIds: "[]" }] }, structure, { callModel });
  const row = result.contents.opaque_rows[0];
  const record = readSdgMapping(row[TOPIC_SDG_MAPPING]);
  // The row keeps its highlight; the snapshot does not duplicate it.
  assert.match(row.opaque_content, /<span data-annotation="gad">Gender-responsive<\/span>/);
  assert.equal(record.content.includes("data-annotation"), false);
  assert.equal(record.content, '<p>Research ethics</p><p>Gender-responsive sampling</p>');
  // Same text, so the snapshot stays current and nothing is re-interpreted: a
  // raw string comparison would call it stale, the text comparison does not.
  assert.equal(record.content === row.opaque_content, false);
  assert.equal(sameSdgMappingContent(record.content, row.opaque_content), true);
  const again = await mapDocumentSdgs(result.contents, structure, { callModel });
  assert.equal(calls, 1);
  assert.deepEqual(again.contents, result.contents);
});
