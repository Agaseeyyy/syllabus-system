"use strict";

// §78/M8 — bulk REGENERATE must not blank populated Week-17-like core cells,
// must keep saved row identities, and must still allow legitimate blank
// references and explicit removals. Pure merge/guard helpers are exercised
// here (no provider, no DB); the durable proposal path is covered in
// ai-update-endpoints-and-versioning.test.js.

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  mergeRegeneratedRow, verifyCoreCellOccupancy, isBlankCell, requestsExplicitRemoval,
} = require("../src/modules/ai/generation/fresh-generation-proposal");

const FIELDS = [
  { name: "content_area" }, { name: "desired_learning_outcomes" },
  { name: "resources_materials" }, { name: "references" }, { name: "time_frame" },
];
const REFERENCES = "references";

const ORIGINAL_CONTENT = "<p><strong>Concept Paper Integration and Implementation Planning</strong></p><ul><li>Defend a concept paper</li></ul><p data-sdg-focus=\"true\">SDG 4</p>";
const ORIGINAL_OUTCOMES = "<p><strong>Week 17 objectives:</strong></p><ul><li>Integrate a concept paper</li></ul>";

function baselineRow(overrides = {}) {
  return {
    _rowId: "a9df29b0-f71c-47ab-a8e8-4ba09b63183e",
    time_frame: "Week 17", content_area: ORIGINAL_CONTENT,
    desired_learning_outcomes: ORIGINAL_OUTCOMES, resources_materials: "<p>Workshop</p>",
    references: "", _sdgMapping: '{"topic":"Concept Paper Integration and Implementation Planning"}',
    ...overrides,
  };
}

test("M8: blank model core cells are repaired from the populated baseline", () => {
  const baseline = baselineRow();
  const model = { _rowId: "model-generated-id", time_frame: "Week 17", content_area: "",
    desired_learning_outcomes: "", resources_materials: "<p>New workshop</p>",
    references: "", citationDiagnostics: { x: 1 } };
  const merged = mergeRegeneratedRow({ row: model, baseline, fields: FIELDS, referencesField: REFERENCES });
  assert.equal(merged.content_area, ORIGINAL_CONTENT, "Week 17 content preserved verbatim");
  assert.equal(merged.desired_learning_outcomes, ORIGINAL_OUTCOMES, "Week 17 outcomes preserved verbatim");
  assert.equal(merged.resources_materials, "<p>New workshop</p>", "non-blank regeneration still applies");
  assert.equal(merged._rowId, baseline._rowId, "model-generated row id rejected for an existing row");
  assert.equal(merged._sdgMapping, baseline._sdgMapping, "managed mapping stays consistent with preserved content");
  assert.equal(Object.hasOwn(merged, "citationDiagnostics"), false, "transient model metadata is not persisted");
});

test("M8: blank HTML wrappers and whitespace count as blank", () => {
  for (const blank of ["", "   ", "<p></p>", "<p><br></p>", "<div>&nbsp;</div>", "<p> <br/> </p>"]) {
    assert.equal(isBlankCell(blank), true, `${JSON.stringify(blank)} is blank`);
  }
  assert.equal(isBlankCell("<p>N/A</p>"), false, "care-week text is not blank");
  const baseline = baselineRow();
  const merged = mergeRegeneratedRow({ row: { content_area: "<p><br></p>", desired_learning_outcomes: "   " },
    baseline, fields: FIELDS, referencesField: REFERENCES });
  assert.equal(merged.content_area, ORIGINAL_CONTENT);
  assert.equal(merged.desired_learning_outcomes, ORIGINAL_OUTCOMES);
});

test("M8: blank references are legitimate and never repaired", () => {
  const baseline = baselineRow({ references: "" });
  const merged = mergeRegeneratedRow({ row: { references: "", content_area: "<p>Rewritten</p>" },
    baseline, fields: FIELDS, referencesField: REFERENCES });
  assert.equal(merged.references, "", "an empty references cell stays empty");
  assert.equal(merged.content_area, "<p>Rewritten</p>");
});

// §79/C3 — live clone replay: Week 17's 224-character citation was preserved
// for content/outcomes/rowId but blanked in the REGENERATE proposal because
// references were excluded from the §78 blank-overwrite guard.
const WEEK17_REFERENCES = "Łukasz Sułkowski et al. 2026. Research Ethics, Integrity, and Transparency. Routledge eBooks. https://api.taylorfrancis.com/content/books/mono/download?identifierName=doi&identifierValue=10.4324/9781003790280&type=googlepdf.";

test("C3/M8: a populated baseline reference survives a blank regeneration value", () => {
  assert.equal(WEEK17_REFERENCES.length, 224, "live Week 17 reference length");
  const baseline = baselineRow({ time_frame: "Week 17", references: WEEK17_REFERENCES });
  const model = { _rowId: "model-generated-id", time_frame: "Week 17",
    content_area: ORIGINAL_CONTENT, desired_learning_outcomes: ORIGINAL_OUTCOMES,
    resources_materials: "<p>Workshop</p>", references: "" };
  const merged = mergeRegeneratedRow({ row: model, baseline, fields: FIELDS, referencesField: REFERENCES });
  assert.equal(merged.references, WEEK17_REFERENCES, "the saved 224-char citation is preserved byte-for-byte");
  assert.equal(merged._rowId, baseline._rowId, "row identity still comes from the baseline");
  assert.equal(merged.content_area, ORIGINAL_CONTENT);
  // Defense in depth: a surviving blank (e.g. a caller bypassing the merge) is
  // repaired too, while a new row with no baseline is not forced to have refs.
  const changes = [{ ...model, references: "" }];
  verifyCoreCellOccupancy({ changes, baselineRows: [baseline], fields: FIELDS,
    referencesField: REFERENCES, section: "learning_plan" });
  assert.equal(changes[0].references, WEEK17_REFERENCES, "occupancy guard repairs references");
  const newRow = [{ references: "" }];
  verifyCoreCellOccupancy({ changes: newRow, baselineRows: [{}], fields: FIELDS,
    referencesField: REFERENCES, section: "learning_plan" });
  assert.equal(newRow[0].references, "", "a new/empty week keeps blank references");
});

test("C3/M8: explicit removal still allows a populated reference to be blanked", () => {
  const baseline = baselineRow({ references: WEEK17_REFERENCES });
  const merged = mergeRegeneratedRow({ row: { content_area: "<p>Kept</p>", references: "" },
    baseline, fields: FIELDS, referencesField: REFERENCES, explicitRemoval: true });
  assert.equal(merged.references, "", "explicit clear/remove wins over preservation");
});

test("M8: an explicit removal instruction still allows blanking", () => {
  assert.equal(requestsExplicitRemoval("Regenerate the Learning Plan."), false);
  assert.equal(requestsExplicitRemoval("Remove the Week 17 content area and clear the outcomes."), true);
  const baseline = baselineRow();
  const merged = mergeRegeneratedRow({ row: { content_area: "", desired_learning_outcomes: "" },
    baseline, fields: FIELDS, referencesField: REFERENCES, explicitRemoval: true });
  assert.equal(merged.content_area, "");
  assert.equal(merged.desired_learning_outcomes, "");
});

test("M8: new rows beyond the baseline keep model fields and model ids", () => {
  const merged = mergeRegeneratedRow({ row: { _rowId: "new-row", time_frame: "Week 20",
    content_area: "<p>New</p>", references: "", citationDiagnostics: {} }, baseline: null, fields: FIELDS, referencesField: REFERENCES });
  assert.equal(merged._rowId, "new-row");
  assert.equal(merged.content_area, "<p>New</p>");
  assert.equal(Object.hasOwn(merged, "citationDiagnostics"), false);
});

test("M8: the occupancy guard repairs a surviving blank and fails without a baseline value", () => {
  const baseline = baselineRow();
  const changes = [{ content_area: "" }];
  const repaired = verifyCoreCellOccupancy({ changes, baselineRows: [baseline], fields: FIELDS,
    referencesField: REFERENCES, section: "learning_plan" });
  assert.equal(repaired[0].content_area, ORIGINAL_CONTENT, "defense-in-depth repair");
  const impossible = [{ content_area: "" }];
  assert.throws(() => verifyCoreCellOccupancy({ changes: impossible,
    baselineRows: [], fields: FIELDS, referencesField: REFERENCES }), /empty required cells/);
});
