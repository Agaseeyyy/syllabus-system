const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeValueSources, getTemplateReadiness } = require("../src/modules/templates/structure/value-sources");
const { buildSlotManifest, buildCompilerArgument } = require("../src/modules/templates/builder/template-compiler");
const { deriveClassification } = require("../src/modules/templates/analysis/derive-classification");
const { toSemanticStructure } = require("../src/modules/templates/docx/native-document-adapter");
const { isAiEnabledVariable, editableLoops } = require("../src/modules/templates/utils/ai-template-schema");
const { normalizeBinding } = require("../src/modules/templates/analysis/bindings");
const { LLM_ALLOWED_BINDINGS } = require("../src/modules/templates/analysis/validate-classification");

test("analysis accepts every grading column role requested by the prompt", () => {
  for (const binding of ["grading_category", "grading_criteria", "grading_description", "grading_percentage"]) {
    assert.equal(LLM_ALLOWED_BINDINGS.has(binding), true);
    assert.equal(normalizeBinding(binding, "grading column"), binding);
  }
});

test("program catalog columns are managed while authored columns and choices stay editable", () => {
  const result = normalizeValueSources({
    variables: [{ name: "sdgs", binding: "sdg_focus" }],
    loops: [{ name: "outcomes", binding: "program_outcomes", fields: [
      { name: "po", binding: "program_outcomes" },
      { name: "pi", binding: "program_indicators" },
      { name: "activity", valueSource: "user", locked: true },
    ] }],
  }, { suggestSources: true });
  assert.equal(result.variables[0].valueSource, "choice");
  assert.equal(result.variables[0].choiceCatalogKey, "sdg");
  assert.equal(result.variables[0].locked, false);
  assert.deepEqual(result.loops[0].fields.map((field) => field.locked), [true, true, false]);
});

test("legacy locks remain unchanged and unknown sources fail", () => {
  const old = { variables: [{ name: "policy", locked: true }], loops: [] };
  assert.deepEqual(normalizeValueSources(old), old);
  assert.equal(getTemplateReadiness(old).ready, true);
  assert.throws(() => normalizeValueSources({ variables: [{ name: "policy", valueSource: "invented" }] }), /Invalid value source/);
});

test("selection lists support scalar columns but cannot replace a whole table", () => {
  assert.throws(() => normalizeValueSources({ loops: [{ name: "options", valueSource: "choice" }] }), /only fill scalar fields/);
  const result = normalizeValueSources({ loops: [{ name: "rows", fields: [{ name: "choice", valueSource: "choice" }] }] });
  assert.equal(result.loops[0].fields[0].valueSource, "choice");
});

test("managed activation validates existing grading targets without requiring a fixed layout", () => {
  const structure = { variables: [{ name: "chair", valueSource: "program" }], loops: [] };
  assert.equal(getTemplateReadiness(structure).ready, true);
  structure.variables.push({ name: "formula", binding: "grading_computation", valueSource: "grading", gradingTemplate: "Class Standing ({{grading.classStanding}})", source: { blockId: "drawing_2_p_0" } });
  structure.loops.push({ name: "weights", binding: "grading_system", valueSource: "grading", fields: [{ name: "criteria", cellIndex: 0 }, { name: "value", cellIndex: 1 }], templateRows: [{ criteria: "New category", value: "40%" }], source: { tableBlockId: "tbl_1" } });
  structure.loops[0].fields[1].binding = "grading_percentage";
  assert.equal(getTemplateReadiness(structure).ready, false, "an unrecognized percentage row must be reviewed");
  structure.loops[0].gradingRowBindings = ["classStanding"];
  assert.equal(getTemplateReadiness(structure).ready, true);
  structure.variables[1].gradingTemplate = "{{grading.unknown}}";
  assert.deepEqual(getTemplateReadiness(structure).missingBindings, ["grading_computation"]);
});

test("drawing content has independent locators without becoming removable body paragraphs", () => {
  const native = {
    content: [{ type: "paragraph", content: [{ type: "run", content: ["Course"] }] }],
    drawingContents: [{ drawingIndex: 3, bodyIndex: 0, content: { content: [
      { type: "paragraph", content: [{ type: "run", content: ["COMPUTATION"] }] },
      { type: "paragraph", content: [{ type: "run", content: ["0.50 + 0.30 + 0.20"] }] },
    ] } }],
  };
  const semantic = toSemanticStructure(native);
  const shape = semantic.sections.filter((section) => section.inShape);
  assert.deepEqual(shape.map((section) => section.blockId), ["drawing_3_p_0", "drawing_3_p_1"]);
  assert.equal(shape[0].bodyIndex, undefined);
  const classification = deriveClassification({ variables: [{ name: "formula", binding: "grading_computation", source: { blockId: shape[0].blockId, endBlockId: shape[1].blockId } }], loops: [] }, semantic);
  const manifest = buildSlotManifest(classification);
  const argument = buildCompilerArgument("source.docx", "compiled.docx", manifest);
  assert.equal(argument.blockScalars.length, 0);
  assert.deepEqual(argument.drawingScalars, [{ tag: "s__block_formula", drawingIndex: 3, startParagraphIndex: 0, endParagraphIndex: 1 }]);
  assert.ok(!argument.removeBody.includes(0));
});

test("signature name and designation can target different paragraphs in one cell", () => {
  const manifest = buildSlotManifest({ variables: [
    { name: "chair", source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 1, paragraphIndex: 0 } },
    { name: "title", source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 1, paragraphIndex: 1 } },
  ], loops: [] });
  const argument = buildCompilerArgument("source.docx", "compiled.docx", manifest);
  assert.deepEqual(argument.tableCellScalars.map((slot) => slot.paragraphIndex), [0, 1]);
});

test("field sources exclude AI even when cached locked flags are missing", () => {
  for (const valueSource of ["template", "program", "course", "grading", "choice"]) {
    assert.equal(isAiEnabledVariable({ name: "managed", valueSource, locked: false, aiConfig: { enabled: true } }), false);
  }
  const loops = editableLoops({ loops: [{ name: "outcomes", valueSource: "program", locked: true, fields: [
    { name: "po", binding: "program_outcomes" },
    { name: "pi", valueSource: "program", locked: false },
    { name: "activity", valueSource: "user" },
  ] }, { name: "grading", valueSource: "grading", fields: [{ name: "percent" }] }] });
  assert.deepEqual(loops.map((loop) => ({ name: loop.name, fields: loop.fields.map((field) => field.name) })), [{ name: "outcomes", fields: ["activity"] }]);
});
