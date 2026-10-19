const test = require("node:test");
const assert = require("node:assert/strict");

const database = require("../src/shared/lib/db");
const prisma = { template: { findUnique: async () => null, update: async () => assert.fail("Unexpected database write") } };
database.prisma = prisma;
const extractorPath = require.resolve("../src/modules/templates/docx/semantic-extractor");
const originalExtractor = require(extractorPath);
const source = {
  sections: [{ blockId: "table", type: "table", fullRows: [["Original policy", "Original outcome"]] }],
};
require.cache[extractorPath].exports = { ...originalExtractor, extractSemanticStructure: async () => source };
const { findStructureAndLockedFields } = require("../src/modules/templates/template.service");
require.cache[extractorPath].exports = originalExtractor;

test("opening saved configuration seeds defaults without replacing saved table content or locks", async (context) => {
  const template = {
    path: "template.docx",
    structure: { variables: [], loops: [{ name: "framework", binding: "user_input",
      source: { tableBlockId: "table", templateRowIndex: 0 },
      fields: [
        { name: "policy", cellIndex: 0, locked: true, valueSource: "template" },
        { name: "outcome", cellIndex: 1, locked: false, valueSource: "user" },
      ],
      templateRows: [{ policy: "<p>Saved custom policy</p>", outcome: "<p>Saved custom outcome</p>" }],
      exampleRows: [{ policy: "Saved policy example", outcome: "Saved outcome example" }],
    }] },
    lockedFields: { framework: [{ policy: "<p>Saved locked policy</p>" }] },
  };
  const before = structuredClone(template);
  context.mock.method(prisma.template, "findUnique", async () => template);
  context.mock.method(prisma.template, "update", async () => assert.fail("Opening configuration must not write to the database"));
  const result = await findStructureAndLockedFields("saved-template");
  assert.deepEqual(result.structure.loops[0].templateRows, before.structure.loops[0].templateRows);
  assert.deepEqual(result.structure.loops[0].exampleRows, before.structure.loops[0].exampleRows);
  assert.deepEqual(result.structure.loops[0].fields.map(field => field.locked), [true, false]);
  assert.deepEqual(result.lockedFields, before.lockedFields);
  assert.deepEqual(result.defaultFields.framework, before.lockedFields.framework);
  assert.deepEqual(template, before);
  assert.equal(result.fileHasStructure, true);
});

test("opening an unlocked table still derives original defaults without replacing saved examples", async (context) => {
  const template = {
    path: "template.docx",
    structure: { variables: [], loops: [{ name: "framework",
      source: { tableBlockId: "table", templateRowIndex: 0 },
      fields: [{ name: "policy", cellIndex: 0, locked: false }],
      exampleRows: [{ policy: "Saved example" }],
    }] },
    lockedFields: {},
  };
  const before = structuredClone(template);
  context.mock.method(prisma.template, "findUnique", async () => template);
  const result = await findStructureAndLockedFields("saved-template");
  assert.deepEqual(result.structure.loops[0].exampleRows, before.structure.loops[0].exampleRows);
  assert.equal(result.structure.loops[0].fields[0].locked, false);
  assert.equal(result.defaultFields.framework[0].policy, "Original policy");
  assert.deepEqual(result.lockedFields, {});
  assert.deepEqual(template, before);
});
