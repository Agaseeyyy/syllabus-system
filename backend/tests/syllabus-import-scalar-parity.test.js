"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const modelPath = require.resolve("../src/shared/lib/llm-client");
const originalModel = require(modelPath);
require.cache[modelPath].exports = { ...originalModel, getDatabaseConfiguredModel: async () => ({}) };
const { mapImportedTextToContents } = require("../src/modules/syllabus/import/mapper");
require.cache[modelPath].exports = originalModel;
const { buildImportSourceBlocks, serializeSectionsForLlm } = require("../src/modules/syllabus/import/extractor");

const sections = [{
  id: "p_overview",
  type: "paragraph",
  fullText: "This course covers Node.js, Express and MySQL full-stack development.",
}];
const sectionsWithCell = [{
  id: "tbl_1",
  type: "table",
  fullRows: [["Course Description", "This course covers Node.js and MySQL."]],
  cellFormats: [[{ runs: [{ text: "Course Description" }] }, { runs: [{ text: "This course covers Node.js and MySQL." }] }]],
}];

async function mapResponse(response, structure, sourceSections = sections) {
  const aiPath = require.resolve("ai");
  const originalAi = require(aiPath);
  require.cache[aiPath].exports = {
    ...originalAi,
    generateText: async () => ({ text: JSON.stringify(response), finishReason: "stop" }),
  };
  try {
    return await mapImportedTextToContents({
      rawText: serializeSectionsForLlm(sourceSections, { includeBlockIds: true }),
      structure,
      sourceBlocks: buildImportSourceBlocks(sourceSections),
    });
  } finally {
    require.cache[aiPath].exports = originalAi;
  }
}

const descriptionStructure = {
  variables: [{ name: "overview", label: "Course Description", binding: "course_description", richText: true }],
  loops: [],
};

test("inline scalar sourceBlocks reference fills the same value as _sourceBlocks", async () => {
  const inline = await mapResponse({ overview: { sourceBlocks: ["p_overview"] } }, descriptionStructure);
  const topLevel = await mapResponse({ overview: "", _sourceBlocks: { overview: ["p_overview"] } }, descriptionStructure);
  assert.match(inline.contents.overview, /Node\.js, Express and MySQL/);
  assert.deepEqual(inline.contents, topLevel.contents);
  assert.deepEqual(inline.unmapped, []);
});

test("inline scalar sourceCell reference resolves to the individual cell", async () => {
  const structure = { variables: [{ name: "overview", label: "Course Description", richText: true }], loops: [] };
  const result = await mapResponse({ overview: { sourceCell: "tbl_1:r0:c1" } }, structure, sectionsWithCell);
  assert.match(result.contents.overview, /This course covers Node\.js and MySQL\./);
  assert.doesNotMatch(result.contents.overview, /Course Description/);
});

test("parity: identical scalars across prod/local template shapes with inline references", async () => {
  const source = [{ id: "p_desc", type: "paragraph", fullText: "This course covers Node.js, Express and MySQL full-stack development." }];
  const scalarNames = ["course_title", "course_description", "suggested_additional_references"];
  const shapes = [
    { label: "prod", semantic: { id: "prod-uuid", role: "generic", confirmed: true } },
    { label: "clone", semantic: { id: "clone-uuid", role: "generic", confirmed: true } },
  ];
  const outputs = [];
  for (const shape of shapes) {
    const structure = { variables: scalarNames.map((name) => ({ name, label: name, semantic: shape.semantic })), loops: [] };
    outputs.push((await mapResponse({
      course_title: "WEB SYSTEMS AND TECHNOLOGIES 3",
      course_description: { sourceBlocks: ["p_desc"] },
      suggested_additional_references: { sourceCell: "p_desc" },
    }, structure, source)).contents);
  }
  assert.deepEqual(outputs[0], outputs[1]);
  assert.match(outputs[0].course_description, /Node\.js, Express and MySQL/);
  assert.match(outputs[0].suggested_additional_references, /Node\.js, Express and MySQL/);
  assert.equal(outputs[0].course_title, "WEB SYSTEMS AND TECHNOLOGIES 3");
});
