"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { validateClassification } = require("../src/modules/templates/analysis/validate-classification");

const STRUCTURE = {
  sections: [
    { blockId: "p_1", type: "paragraph", fullText: "I. COURSE INFORMATION" },
    {
      blockId: "tbl_2",
      type: "table",
      rows: 4,
      cols: 2,
      fullRows: [["Course Code:", "IT 316"], ["Title:", "Capstone"], ["a", "b"], ["c", "d"]],
    },
    {
      blockId: "tbl_3",
      type: "table",
      rows: 6,
      cols: 4,
      fullRows: [
        ["PO1", "Be able", "PI 1", "Indicator"],
        ["", "Next outcome", "PI 2", "Indicator"],
        ["PO2", "Outcome", "PI 3", "Indicator"],
        ["", "x", "y", "z"],
        ["", "x", "y", "z"],
        ["", "x", "y", "z"],
      ],
    },
  ],
};

const kinds = (issues) => issues.map((i) => i.kind).sort();

test("learning-plan mappings are corrected during analysis using the same required roles as saving", async () => {
  const { analyzeTemplateStructure } = require("../src/modules/templates/analysis/structure-classifier");
  const { confirmSemanticMappings } = require("../src/modules/templates/structure/semantic-mappings");
  const semantic = { sections: [{ blockId: "tbl_plan", type: "table", rows: 2, cols: 2,
    fullRows: [["Session allocation", "Subject matter"], ["Opening session", "Orientation"]] }] };
  const fields = [
    { name: "allocation", label: "Session allocation", cellIndex: 0, binding: "week_range", semanticRole: "generic" },
    { name: "subject", label: "Subject matter", cellIndex: 1, binding: "learning_content", semanticRole: "learning_content" },
  ];
  const raw = { variables: [], loops: [{ name: "opaque", binding: "learning_plan", semanticRole: "learning_plan",
    source: { tableBlockId: "tbl_plan", templateRowIndex: 1 }, fields }], lockedFields: [] };
  const issues = validateClassification(raw, semantic);
  assert.ok(issues.some(issue => issue.kind === "learning_plan_column_mapping" && issue.slot === "loop:opaque"));
  let repairs = 0;
  const { SYSTEM_PROMPT } = require("../src/modules/templates/analysis/prompt");
  const result = await analyzeTemplateStructure(semantic, { generateText: async ({ system }) => {
    if (system === SYSTEM_PROMPT) return { text: JSON.stringify(raw) };
    if (!system.includes("RE-ASK MODE")) return { text: JSON.stringify({ variables: [] }) };
    repairs += 1;
    return { text: JSON.stringify({ fixes: [{ slot: "loop:opaque", fields: [
      { ...fields[0], semanticRole: "week_range" }, fields[1],
    ] }] }) };
  } });
  assert.equal(repairs, 1);
  assert.doesNotThrow(() => confirmSemanticMappings(result));
  const duplicate = structuredClone(raw);
  duplicate.loops[0].fields = fields.map(field => ({ ...field, semanticRole: "week_range" }));
  assert.ok(validateClassification(duplicate, semantic).some(issue => issue.kind === "learning_plan_column_mapping"));
});

test("analysis calls use greedy sampling without sending topP under temperature 0", async () => {
  const { analyzeTemplateStructure } = require("../src/modules/templates/analysis/structure-classifier");
  const { SYSTEM_PROMPT } = require("../src/modules/templates/analysis/prompt");
  const semantic = { sections: [{ blockId: "p_1", type: "paragraph", fullText: "I. COURSE INFORMATION" }] };
  const calls = [];
  const valid = JSON.stringify({
    variables: [{ name: "course_info", binding: "user_input", source: { blockId: "p_1" } }],
    loops: [], replaceableRegions: [],
  });
  await analyzeTemplateStructure(semantic, { generateText: async (args) => {
    calls.push(args);
    if (args.system === SYSTEM_PROMPT) return { text: valid };
    return { text: JSON.stringify({ variables: [] }) };
  } });
  assert.ok(calls.length > 0);
  for (const args of calls) {
    assert.equal(args.temperature, 0);
    assert.equal(Object.hasOwn(args, "topP"), false, "topP must not be sent with greedy sampling (code 3054)");
  }
});

test("reference classification requires an explicit resource scope before compilation", () => {
  const variable = { name: "opaque", binding: "references", semanticRole: "references", source: { blockId: "p_1" } };
  assert.ok(validateClassification({ variables: [variable], loops: [] }, STRUCTURE).some(issue => issue.kind === "resource_content"));
  for (const resourceContent of ["tools", "references", "mixed"]) {
    assert.ok(!validateClassification({ variables: [{ ...variable, resourceContent }], loops: [] }, STRUCTURE).some(issue => issue.kind === "resource_content"));
  }
});

test("clean classification produces no issues", () => {
  const raw = {
    variables: [
      { name: "course_code", binding: "course_code", source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 1 } },
      { name: "instructor_note", binding: "user_input", source: { blockId: "p_1" } },
      { name: "banner_title", locked: true, source: { blockId: "p_1" } },
    ],
    loops: [
      {
        name: "po_group",
        binding: "program_outcomes",
        source: { tableBlockId: "tbl_3", templateRowIndex: 0, rowSpan: 2 },
        fields: [{ name: "outcome", cellIndex: 1 }, { name: "po_anchor", cellIndex: 0, binding: "program_outcomes", locked: true }],
      },
    ],
    replaceableRegions: [],
  };
  assert.deepEqual(validateClassification(raw, STRUCTURE), []);
});

test("unresolved and out-of-range pointers are reported", () => {
  const raw = {
    variables: [
      { name: "ghost", binding: "user_input", source: { blockId: "tbl_99" } },
      { name: "far_cell", binding: "user_input", source: { blockId: "tbl_2", rowIndex: 9, cellIndex: 5 } },
    ],
    loops: [
      { name: "bad_loop", source: { tableBlockId: "tbl_2", templateRowIndex: 4 }, fields: [{ name: "col", cellIndex: 2 }] },
    ],
  };
  const issues = validateClassification(raw, STRUCTURE);
  assert.ok(kinds(issues).includes("unresolved_block"));
  assert.ok(kinds(issues).includes("pointer_out_of_range"));
  const rowIssue = issues.find((i) => i.slot === "loop:bad_loop");
  assert.match(rowIssue.detail, /templateRowIndex/);
});

test("bindings: unknown rejected, dotted allowed, user_input required on open variables", () => {
  const raw = {
    variables: [
      { name: "wild_guess", binding: "dean_signature_matrix", source: { blockId: "p_1" } },
      { name: "instructor_names", binding: "course.instructors.names", source: { blockId: "p_1" } },
      { name: "forgot_to_decide", source: { blockId: "p_1" } },
    ],
    loops: [],
  };
  const kinds_ = kinds(validateClassification(raw, STRUCTURE));
  assert.ok(kinds_.includes("unknown_binding"));
  assert.ok(kinds_.includes("missing_binding"));
  assert.equal(kinds_.filter((k) => k === "unknown_binding").length, 1);
});

test("duplicate names across variables and loops are reported", () => {
  const raw = {
    variables: [{ name: "References", binding: "references", source: { blockId: "p_1" } }],
    loops: [
      { name: "references", source: { tableBlockId: "tbl_2", templateRowIndex: 0 }, fields: [{ name: "item", cellIndex: 0 }] },
    ],
  };
  const issues = validateClassification(raw, STRUCTURE);
  const dupes = issues.filter((i) => i.kind === "duplicate_name");
  assert.equal(dupes.length, 1);
  assert.match(dupes[0].slot, /^loop:/);
});

test("two variables pointing at the same cell with different names conflict", () => {
  const raw = {
    variables: [
      { name: "course_code", binding: "course_code", source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 1 } },
      { name: "subject_code", binding: "user_input", source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 1 } },
    ],
    loops: [],
  };
  assert.ok(kinds(validateClassification(raw, STRUCTURE)).includes("conflicting_pointers"));
});

test("replaceable regions referencing unknown blocks are reported", () => {
  const raw = {
    variables: [],
    loops: [],
    replaceableRegions: [
      { variableName: "rubric_block", anchorBlockId: "p_1", tableBlockIds: ["tbl_77"], paragraphBlockIds: [] },
    ],
  };
  const issues = validateClassification(raw, STRUCTURE);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, "unresolved_block");
  assert.equal(issues[0].slot, "region:rubric_block");
});

test("non-object classification is a single bad_shape issue", () => {
  assert.equal(validateClassification(null, STRUCTURE)[0].kind, "bad_shape");
});

test("PO-led columns without a program_outcomes binding are flagged", () => {
  const structure = {
    sections: [{
      blockId: "tbl_9",
      type: "table",
      rows: 3,
      cols: 2,
      fullRows: [
        ["PO1: Alpha outcome", "PI 1: alpha"],
        ["PO2: Beta outcome", "PI 2: beta"],
        ["PO3: Gamma outcome", "PI 3: gamma"],
      ],
    }],
  };
  const raw = {
    variables: [],
    loops: [{
      name: "matrix",
      source: { tableBlockId: "tbl_9", templateRowIndex: 0, rowSpan: 3 },
      fields: [{ name: "po", cellIndex: 0, locked: true }, { name: "pi", cellIndex: 1, locked: true }],
    }],
    replaceableRegions: [],
  };
  const flagged = validateClassification(raw, structure);
  const issue = flagged.find((i) => i.kind === "unanchored_outcome_loop");
  assert.ok(issue, "an unanchored outcome column must be reported");
  assert.equal(issue.blockId, "tbl_9");
  assert.equal(issue.slot, "loop:matrix");

  raw.loops[0].fields[0].binding = "program_outcomes";
  assert.equal(
    validateClassification(raw, structure).some((i) => i.kind === "unanchored_outcome_loop"),
    false,
    "binding the outcome column clears the issue",
  );
});

test("outcome matrix roles require distinct template, program, and user sources", () => {
  const matrix = {
    sections: [{
      blockId: "tbl_matrix",
      type: "table",
      rows: 3,
      cols: 5,
      fullRows: [
        ["Intended Learning Outcomes (ILO)", "", "", "", ""],
        ["Core Values", "Institutional Learning Outcomes (ILOs)", "Program Educational Objectives (PEOs)", "Program Outcomes (POs)", "Course Outcomes (COs)"],
        ["Institution value", "ILO1: Learning outcome.", "PEO1: Objective.", "PO1: Outcome. PO2: Another outcome.", ""],
      ],
    }],
  };
  const raw = {
    variables: [],
    loops: [{
      name: "alignment",
      binding: "constructive_alignment",
      valueSource: "program",
      source: { tableBlockId: "tbl_matrix", templateRowIndex: 2, rowSpan: 1 },
      fields: [
        { name: "core", label: "Core Values", cellIndex: 0, binding: "user_input", semanticRole: "core_value", valueSource: "template", locked: true },
        { name: "ilos", label: "Institutional Learning Outcomes", cellIndex: 1, binding: "user_input", semanticRole: "institutional_learning_outcome", valueSource: "template", locked: true },
        { name: "peos", label: "Program Educational Objectives", cellIndex: 2, binding: "user_input", semanticRole: "program_educational_objective", valueSource: "template", locked: true },
        { name: "pos", label: "Program Outcomes", cellIndex: 3, binding: "program_outcomes", semanticRole: "program_outcome", valueSource: "program", locked: false },
        { name: "cos", label: "Course Outcomes", cellIndex: 4, binding: "course_outcomes", semanticRole: "course_outcome", valueSource: "user", locked: false },
      ],
    }],
  };
  assert.deepEqual(validateClassification(raw, matrix), []);

  raw.loops[0].fields[1] = {
    ...raw.loops[0].fields[1],
    binding: "program_outcomes",
    valueSource: "program",
    locked: false,
  };
  const mismatch = validateClassification(raw, matrix).find(issue => issue.kind === "outcome_column_mapping");
  assert.ok(mismatch);
  assert.equal(mismatch.slot, "field:alignment.ilos");
  assert.match(mismatch.detail, /institutional_learning_outcome/);

  raw.loops[0].fields[1] = { ...raw.loops[0].fields[1], semanticRole: "peo_column" };
  assert.equal(validateClassification(raw, matrix).find(issue => issue.kind === "invalid_semantic_role")?.slot, "field:alignment.ilos");

  raw.loops[0].fields[1] = {
    ...raw.loops[0].fields[1],
    semanticRole: "institutional_learning_outcome",
    binding: "user_input",
    valueSource: "template",
    locked: true,
  };
  raw.loops[0].fields.push({ ...raw.loops[0].fields[3], name: "other_po" });
  const duplicate = validateClassification(raw, matrix).find(issue => issue.kind === "outcome_column_mapping" && issue.detail.includes("multiple columns"));
  assert.ok(duplicate);
  assert.match(duplicate.detail, /semanticRole 'program_outcome'/);
});
