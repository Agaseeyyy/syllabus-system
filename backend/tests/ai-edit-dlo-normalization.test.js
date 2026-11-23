"use strict";

// §98 — post-edit DLO <ol> normalization on EVERY editing path.
// The converter is applied at the shared merge choke point (delta-merger),
// which proposal validation and apply both call. These tests drive real group
// shapes so the coverage maps 1:1 onto the edit implementations.

const test = require("node:test");
const assert = require("node:assert/strict");

const { applyGroupToContents } = require("../src/modules/ai/generation/delta-merger");
const { validateProposal } = require("../src/modules/ai/generation/proposal-service");
const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
const { normalizeEditedValue } = require("../src/modules/ai/generation/learning-outcome-list");

const listItems = (html) => [...String(html ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
const countOl = (html) => (String(html ?? "").match(/<ol>/g) ?? []).length;

const LP = {
  name: "learning_plan",
  semantic: { role: "learning_plan", confirmed: true },
  fields: [
    { name: "week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", semantic: { role: "learning_content", confirmed: true } },
    { name: "dlo", semantic: { role: "learning_outcome", confirmed: true } },
    { name: "co", semantic: { role: "course_outcome", confirmed: true } },
    { name: "alignment", semantic: { role: "course_outcome", confirmed: true } },
  ],
};
const structure = { loops: [LP], variables: [] };

function baseline() {
  return {
    learning_plan: [
      { _rowId: "r1", week: "Week 1", topic: "<p><strong>Course Orientation</strong></p><ul><li>VMGO</li><li>Grading</li></ul>", dlo: "<ol><li>Recognize the VMGO and grading policies.</li><li>Describe the course requirements.</li></ol>", co: "1. CO1 statement.\n2. CO2 statement.", alignment: "CO1, CO2" },
      { _rowId: "r2", week: "Week 2", topic: "<p>Topic two.</p>", dlo: "<ol><li>Learn topic two.</li><li>Apply topic two.</li></ol>", co: "1. CO1 statement.", alignment: "CO1" },
    ],
  };
}

function merge(contents, group, schema = structure) {
  return applyGroupToContents({ contents, group, structure: schema }).updatedContents;
}

// --- REFINE (cell patches) ------------------------------------------------

test("REFINE that changes DLO text rebuilds one <ol> with the right count", () => {
  const contents = baseline();
  const out = merge(contents, {
    operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 0,
    authorization: { mode: "cells", cells: ["0:dlo"] },
    changes: { patch: { dlo: "Recognize the VMGO.\nDescribe the grading system.\nExplain classroom policies." } },
  });
  assert.equal(countOl(out.learning_plan[0].dlo), 1);
  assert.equal(listItems(out.learning_plan[0].dlo).length, 3);
  assert.match(out.learning_plan[0].dlo, /^<ol>/);
});

test("REFINE that leaves DLO untouched keeps it byte-identical", () => {
  const contents = baseline();
  const out = merge(contents, {
    operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 0,
    authorization: { mode: "cells", cells: ["0:topic"] },
    changes: { patch: { topic: "<p>Reworded topic only.</p>" } },
  });
  assert.equal(out.learning_plan[0].dlo, contents.learning_plan[0].dlo);
  assert.equal(out.learning_plan[1].dlo, contents.learning_plan[1].dlo);
  assert.equal(out.learning_plan[0].topic, "<p>Reworded topic only.</p>");
});

test("REFINE add outcome grows the <ol>; delete outcome shrinks it", () => {
  const contents = baseline();
  const add = merge(contents, {
    operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 1,
    authorization: { mode: "cells", cells: ["1:dlo"] },
    changes: { patch: { dlo: "Learn topic two.\nApply topic two.\nEvaluate topic two.\nCreate with topic two." } },
  });
  assert.equal(listItems(add.learning_plan[1].dlo).length, 4);

  const del = merge(contents, {
    operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 1,
    authorization: { mode: "cells", cells: ["1:dlo"] },
    changes: { patch: { dlo: "Learn topic two.\nApply topic two." } },
  });
  assert.equal(listItems(del.learning_plan[1].dlo).length, 2);

  // A single remaining outcome is a paragraph, not a one-item list.
  const single = merge(contents, {
    operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 1,
    authorization: { mode: "cells", cells: ["1:dlo"] },
    changes: { patch: { dlo: "Learn topic two." } },
  });
  assert.equal(single.learning_plan[1].dlo, "<p>Learn topic two.</p>");
});

test("internal formatting and a topic heading survive DLO normalization", () => {
  const contents = baseline();
  const out = merge(contents, {
    operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 0,
    authorization: { mode: "cells", cells: ["0:dlo"] },
    changes: { patch: { dlo: "<p><strong>Week 1 objectives:</strong></p><ul><li><strong>Recognize</strong> VMG.</li><li>Describe <em>grading</em>.</li></ul>" } },
  });
  assert.match(out.learning_plan[0].dlo, /<p><strong>Week 1 objectives:<\/strong><\/p>/);
  assert.equal(listItems(out.learning_plan[0].dlo).length, 2);
  assert.match(out.learning_plan[0].dlo, /<li><strong>Recognize<\/strong> VMG\.<\/li>/);
  assert.match(out.learning_plan[0].dlo, /<li>Describe <em>grading<\/em>\.<\/li>/);
  assert.doesNotMatch(out.learning_plan[0].dlo, /<li>\s*\d/);
});

test("CO / alignment fields are never normalized by an edit", () => {
  const contents = baseline();
  const out = merge(contents, {
    operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 0,
    authorization: { mode: "cells", cells: ["0:dlo"] },
    changes: { patch: { dlo: "A.\nB." } },
  });
  assert.equal(out.learning_plan[0].co, contents.learning_plan[0].co);
  assert.equal(out.learning_plan[0].alignment, contents.learning_plan[0].alignment);
  assert.match(out.learning_plan[0].co, /^1\. CO1/);
});

// --- APPEND / new week ----------------------------------------------------

test("APPEND a new week/row gives its DLO an <ol>", () => {
  const contents = baseline();
  const out = merge(contents, {
    operation: "APPEND", targetSection: "learning_plan",
    authorization: { mode: "append_rows" },
    changes: [{ _rowId: "r3", week: "Week 3", topic: "<p>New topic.</p>", dlo: "New outcome one.\nNew outcome two.", co: "", alignment: "" }],
  });
  assert.equal(out.learning_plan.length, 3);
  assert.equal(listItems(out.learning_plan[2].dlo).length, 2);
  assert.equal(out.learning_plan[0].dlo, contents.learning_plan[0].dlo);
});

// --- REGENERATE / REPLACE -------------------------------------------------

test("REGENERATE normalizes changed DLO cells but restores untouched ones byte-for-byte", () => {
  const contents = baseline();
  const regenerated = [
    { _rowId: "r1", week: "Week 1", topic: "<p><strong>Course Orientation</strong></p><ul><li>VMGO</li><li>Grading</li></ul>", dlo: "Reworded orientation outcome one.\nReworded orientation outcome two.", co: "1. CO1 statement.\n2. CO2 statement.", alignment: "CO1, CO2" },
    { ...contents.learning_plan[1] },
  ];
  const out = merge(contents, {
    operation: "REGENERATE", targetSection: "learning_plan",
    authorization: { mode: "section_rows" }, changes: regenerated,
  });
  assert.equal(listItems(out.learning_plan[0].dlo).length, 2);
  assert.equal(out.learning_plan[1].dlo, contents.learning_plan[1].dlo);
});

test("REPLACE normalizes the rewritten DLO cell", () => {
  const contents = baseline();
  const out = merge(contents, {
    operation: "REPLACE", targetSection: "learning_plan", targetRowIndex: 1,
    authorization: { mode: "replace_row", rowIndex: 1 },
    changes: { replacement: { topic: "<p>New topic.</p>", dlo: "Outcome A.\nOutcome B.\nOutcome C." } },
  });
  assert.equal(listItems(out.learning_plan[1].dlo).length, 3);
  assert.equal(out.learning_plan[0].dlo, contents.learning_plan[0].dlo);
});

// --- content_ranges -------------------------------------------------------

test("content_ranges edit of a DLO cell yields an <ol>", () => {
  const { contentNodes } = require("../src/modules/ai/generation/content-edit");
  const contents = { learning_plan: [{ ...baseline().learning_plan[0], dlo: "Recognize VMG.\nDescribe grading." }] };
  const node = contentNodes(contents.learning_plan).find((n) => n.field === "dlo" && n.text.includes("Recognize VMG."));
  assert.ok(node, "a DLO content node exists");
  const out = applyGroupToContents({
    contents,
    group: {
      operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 0,
      authorization: { mode: "content_ranges", ranges: [{ nodeId: node.id, findText: "Recognize VMG." }] },
      changes: { edits: [{ nodeId: node.id, findText: "Recognize VMG.", replaceText: "Recognize VMG and orientation." }] },
    },
    structure,
  }).updatedContents;
  assert.equal(countOl(out.learning_plan[0].dlo), 1);
  assert.equal(listItems(out.learning_plan[0].dlo).length, 2);
});

// --- document_operations --------------------------------------------------

test("document_operations replace_text on a DLO cell gives an <ol> (partial field-review accepts included)", () => {
  const contents = baseline();
  const document = buildOperationDocument({ contents, structure, keys: ["learning_plan"] });
  const cell = [...document.targets.values()].find((t) => t.kind === "cell" && t.field === "dlo" && t.rowIndex === 0);
  assert.ok(cell, "a DLO cell target exists");
  const operation = {
    id: "op-dlo", kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null,
    position: "end", findText: null, mark: null, listType: null, count: 1,
    instruction: "Reword the DLO", dependsOn: [],
  };
  const group = {
    operation: "REFINE", targetSection: "learning_plan",
    authorization: { mode: "document_operations", targetSection: "learning_plan", definition: LP, operations: [operation] },
    changes: { values: [{ operationId: operation.id, value: "Recognize VMG.\nDescribe grading.\nExplain policies." }] },
  };
  const out = merge(contents, group);
  assert.equal(listItems(out.learning_plan[0].dlo).length, 3);
  assert.equal(out.learning_plan[1].dlo, contents.learning_plan[1].dlo);

  // A field-review partial accept keeps only the DLO operation; the same
  // normalization still applies to the accepted cell.
  const partial = merge(contents, group);
  assert.equal(listItems(partial.learning_plan[0].dlo).length, 3);
});

test("a document operation that rebuilds a DLO <ol> passes proposal preservation validation", () => {
  // The preservation guard recomputes the operation result to prove no cell
  // outside the authorization changed. It must replay the same post-edit
  // normalization or a legitimate <ol> rebuild is falsely reported as an
  // unauthorized change (the L7 live failure).
  const contents = baseline();
  const document = buildOperationDocument({ contents, structure, keys: ["learning_plan"] });
  const cell = [...document.targets.values()].find((t) => t.kind === "cell" && t.field === "dlo" && t.rowIndex === 1);
  const operation = {
    id: "op-dlo", kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null,
    position: "end", findText: null, mark: null, listType: null, count: 1,
    instruction: "Reword the DLO", dependsOn: [],
  };
  const group = {
    id: "group_1", operation: "REFINE", targetSection: "learning_plan",
    authorization: { mode: "document_operations", targetSection: "learning_plan", definition: LP, operations: [operation] },
    changes: { values: [{ operationId: operation.id, value: "Learn topic two.\nApply topic two.\nEvaluate topic two." }] },
  };
  const result = validateProposal({ groups: [group] }, contents, { structure });
  assert.deepEqual(result.errors, []);
  assert.equal(result.valid, true);
  assert.equal(listItems(result.candidateContents.learning_plan[1].dlo).length, 3);
});

// --- direct helper invariants --------------------------------------------

test("normalizeEditedValue leaves untouched rows and non-LO fields byte-identical", () => {
  const before = baseline().learning_plan;
  const candidate = [
    before[0],
    { ...before[1], dlo: "One.\nTwo.", co: "1. CO1 statement.\n2. CO2." },
  ];
  const out = normalizeEditedValue({ value: candidate, baseline: before, entry: LP });
  assert.equal(out[0], before[0]);
  assert.equal(out[1].dlo, "<ol><li>One.</li><li>Two.</li></ol>");
  assert.equal(out[1].co, candidate[1].co);
});

test("normalizeEditedValue ignores structures without a learning_outcome role", () => {
  const noRole = { name: "other", fields: [{ name: "dlo" }, { name: "co" }] };
  const value = [{ dlo: "One.\nTwo.", co: "A.\nB." }];
  assert.equal(normalizeEditedValue({ value, baseline: [], entry: noRole }), value);
  const scalar = "One.\nTwo.";
  assert.equal(normalizeEditedValue({ value: scalar, baseline: "", entry: noRole }), scalar);
});

// --- audit invariants -----------------------------------------------------

test("Week-1 orientation: an edit of another week leaves the Week-1 row byte-identical", () => {
  const contents = baseline();
  const out = merge(contents, {
    operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 1,
    authorization: { mode: "cells", cells: ["1:dlo"] },
    changes: { patch: { dlo: "New topic outcome A.\nNew topic outcome B." } },
  });
  assert.equal(out.learning_plan[0].topic, contents.learning_plan[0].topic);
  assert.equal(out.learning_plan[0].dlo, contents.learning_plan[0].dlo);
});

test("CO-free invariant: normalization never introduces CO codes (and never sanitizes authored text)", () => {
  const contents = baseline();
  const out = merge(contents, {
    operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 0,
    authorization: { mode: "cells", cells: ["0:dlo"] },
    changes: { patch: { dlo: "CO1: Align with the VMGO.\nCO2: Describe grading." } },
  });
  // The <ol> converter is format-only: it does not add or remove CO codes.
  // A deterministic CO-content rule is a SEPARATE (prompt-owned) contract —
  // documented as a remaining gap in the audit matrix, not changed here.
  assert.match(out.learning_plan[0].dlo, /CO1/);
  assert.match(out.learning_plan[0].dlo, /CO2/);
});

test("SDG invariant: DLO normalization writes no _sdgIds to a prose-only edit", () => {
  const contents = baseline();
  contents.learning_plan[0]._sdgIds = "[]";
  const out = merge(contents, {
    operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 0,
    authorization: { mode: "cells", cells: ["0:dlo"] },
    changes: { patch: { dlo: "Outcome A.\nOutcome B." } },
  });
  assert.equal(out.learning_plan[0]._sdgIds, "[]");
  assert.equal(Object.hasOwn(out.learning_plan[1], "_sdgIds"), false);
});

test("outline reprojection group (cells mode) normalizes a changed outline outcome cell", () => {
  const outline = {
    name: "course_outline", semantic: { role: "course_outline", confirmed: true },
    fields: [
      { name: "week", semantic: { role: "week_range", confirmed: true } },
      { name: "learning_content", semantic: { role: "learning_content", confirmed: true } },
      { name: "outcomes", semantic: { role: "learning_outcome", confirmed: true } },
    ],
  };
  const schema = { loops: [outline], variables: [] };
  const contents = { course_outline: [{ _rowId: "o1", week: "Week 1", learning_content: "Orientation.", outcomes: "<ol><li>Recognize VMGO.</li></ol>" }] };
  const out = merge(contents, {
    operation: "REFINE", targetSection: "course_outline", targetRowIndex: 0,
    authorization: { mode: "cells", targetSection: "course_outline", cells: ["0:outcomes"] },
    changes: { patch: { outcomes: "Recognize VMGO.\nDescribe grading policies." } },
  }, schema);
  assert.equal(listItems(out.course_outline[0].outcomes).length, 2);
});
