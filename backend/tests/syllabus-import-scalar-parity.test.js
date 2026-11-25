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

test("fabricated rubric and CQI fallbacks are dropped and reported as unmapped", async () => {
  const structure = {
    variables: [
      { name: "overview", label: "Course Description", binding: "course_description" },
      { name: "rubric_block", label: "IX. COURSE ASSESSMENT MEASURES", binding: "user_input", semantic: { role: "rubric" }, richText: true },
      { name: "cqi_block", label: "Continuous Quality Improvement Measures", binding: "cqi_measures", semantic: { role: "cqi_measures" }, richText: true },
    ],
    loops: [],
  };
  const result = await mapResponse({
    overview: "This course covers Node.js, Express and MySQL full-stack development.",
    rubric_block: "<p>MIDTERM PROJECT RUBRIC Criteria Rating 20 15 10 5 Data Model and Schema Entities, keys and cardinality are complete and normalized.</p>",
    cqi_block: "<p>The instructor reviews quiz and laboratory exercise results every two weeks and reteaches topics where class mastery falls below 75%.</p>",
  }, structure);
  assert.equal(result.contents.rubric_block, "");
  assert.equal(result.contents.cqi_block, "");
  assert.equal(result.contents.overview, "This course covers Node.js, Express and MySQL full-stack development.");
  assert.deepEqual(result.unmapped.map((item) => item.heading), [
    "IX. COURSE ASSESSMENT MEASURES", "Continuous Quality Improvement Measures",
  ]);
});

test("verbatim source text for a grounded role survives the guard", async () => {
  const cqiSections = [{ id: "p_cqi", type: "paragraph", fullText: "The instructor reviews quiz results every two weeks and reteaches topics." }];
  const structure = {
    variables: [{ name: "cqi_block", label: "Continuous Quality Improvement Measures", semantic: { role: "cqi_measures" }, richText: true }],
    loops: [],
  };
  const result = await mapResponse({
    cqi_block: "<p>The instructor reviews quiz results every two weeks and reteaches topics.</p>",
  }, structure, cqiSections);
  assert.match(result.contents.cqi_block, /instructor reviews quiz results every two weeks/);
  assert.deepEqual(result.unmapped, []);
});

test("fabricated rubric/CQI fallbacks are dropped for alias template shapes too", async () => {
  // Prod-style canonical roles are covered by the previous test. These are the
  // shapes an older/ad-hoc template can use: canonical role omitted, destination
  // identified only by binding, storage name, or visible label.
  const aliasStructure = {
    variables: [
      { name: "overview", label: "Course Description", binding: "course_description" },
      { name: "course_assessment_measures", label: "Section IX", binding: "user_input", semantic: { role: "generic", confirmed: true } },
      { name: "cqi_by_binding", label: "Quality Improvement", binding: "cqi_measures", semantic: { role: "generic", confirmed: true } },
      { name: "assessment_by_label", label: "IX. COURSE ASSESSMENT MEASURES", binding: "user_input", semantic: { role: "generic", confirmed: true } },
    ],
    loops: [],
  };
  const fabricatedCqi = "<p>1. The instructor reviews quiz and laboratory exercise results every two weeks and reteaches topics where class mastery falls below 75%.</p>";
  const fabricatedRubric = "<p>MIDTERM PROJECT RUBRIC Criteria Rating 20 15 10 5 Data Model and Schema Entities keys and cardinality are complete and normalized.</p>";
  const result = await mapResponse({
    overview: "This course covers Node.js, Express and MySQL full-stack development.",
    course_assessment_measures: fabricatedRubric,
    cqi_by_binding: fabricatedCqi,
    assessment_by_label: fabricatedRubric,
  }, aliasStructure);
  assert.equal(result.contents.course_assessment_measures, "");
  assert.equal(result.contents.cqi_by_binding, "");
  assert.equal(result.contents.assessment_by_label, "");
  assert.equal(result.contents.overview, "This course covers Node.js, Express and MySQL full-stack development.");
  assert.deepEqual(result.unmapped.map((item) => item.heading), [
    "Section IX", "Quality Improvement", "IX. COURSE ASSESSMENT MEASURES",
  ]);
});

test("grounded CQI/CAM fallbacks survive the guard for alias template shapes", async () => {
  const grounded = "<p>The instructor reviews quiz results every two weeks and reteaches topics.</p>";
  const source = [{ id: "p_cqi", type: "paragraph", fullText: "The instructor reviews quiz results every two weeks and reteaches topics." }];
  const structure = {
    variables: [
      { name: "course_assessment_measures", label: "Section IX", binding: "user_input", semantic: { role: "generic", confirmed: true } },
      { name: "cqi_by_binding", label: "Quality Improvement", binding: "cqi_measures", semantic: { role: "generic", confirmed: true } },
    ],
    loops: [],
  };
  const result = await mapResponse({
    course_assessment_measures: grounded,
    cqi_by_binding: grounded,
  }, structure, source);
  assert.match(result.contents.course_assessment_measures, /instructor reviews quiz results every two weeks/);
  assert.match(result.contents.cqi_by_binding, /instructor reviews quiz results every two weeks/);
  assert.deepEqual(result.unmapped, []);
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
