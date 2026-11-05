"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { TemplateStructureSchema } = require("@syllabus-system/shared");
const { allowsIndependentWeeklySources, confirmSemanticMappings } = require("../src/modules/templates/structure/semantic-mappings");
const { applyReAskFixes } = require("../src/modules/templates/analysis/re-ask");
const { generateTaggedStructure } = require("../src/modules/templates/template-compile.service");

test("reference purpose survives configuration, and only confirmed additional views permit independent weekly sources", () => {
  const entry = { name: "section_vi", label: "Suggested Additional References", locked: false, resourceContent: "references",
    referencePurpose: "additional", semantic: { id: "11111111-1111-4111-8111-111111111111", role: "references", confirmed: false } };
  const structure = { variables: [entry], loops: [] };
  assert.equal(allowsIndependentWeeklySources(structure), false);
  const saved = confirmSemanticMappings(TemplateStructureSchema.parse(structure));
  assert.equal(saved.variables[0].referencePurpose, "additional");
  assert.equal(allowsIndependentWeeklySources(saved), true);
  const legacy = { variables: [{ ...entry, referencePurpose: undefined, semantic: { ...entry.semantic, confirmed: true } }], loops: [] };
  assert.equal(allowsIndependentWeeklySources(legacy), false, "heading and examples do not silently opt in a stored template");
  assert.equal(allowsIndependentWeeklySources({ ...saved, variables: [...saved.variables, legacy.variables[0]] }), false);
  assert.equal(allowsIndependentWeeklySources({ variables: [], loops: [] }), false);
  assert.throws(() => confirmSemanticMappings({ ...structure, variables: [{ ...entry, resourceContent: "tools" }] }), /not applicable/);
  assert.equal(TemplateStructureSchema.safeParse({ ...structure, variables: [{ ...entry, referencePurpose: "guessed" }] }).success, false);
});

test("classification re-ask preserves a corrected explicit reference purpose", () => {
  const original = { variables: [{ name: "section_vi", resourceContent: "references", semanticRole: "references" }], loops: [] };
  const fixed = applyReAskFixes(original, [{ slot: "variable:section_vi", referencePurpose: "additional" }]);
  assert.equal(original.variables[0].referencePurpose, undefined);
  assert.equal(fixed.variables[0].referencePurpose, "additional");
});

test("compile carries explicit purpose without inferring it from an additional-references heading", () => {
  const variable = { name: "section_vi", label: "Suggested Additional References", locked: false, valueSource: "user",
    resourceContent: "references", referencePurpose: "additional", source: { blockId: "p_1" },
    semantic: { id: "11111111-1111-4111-8111-111111111111", role: "references", confirmed: true } };
  assert.equal(generateTaggedStructure({ variables: [variable], loops: [] }).variables[0].referencePurpose, "additional");
  delete variable.referencePurpose;
  assert.equal(generateTaggedStructure({ variables: [variable], loops: [] }).variables[0].referencePurpose, undefined);
});
