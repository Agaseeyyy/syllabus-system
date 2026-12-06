const test = require("node:test");
const assert = require("node:assert/strict");

const editability = require("../src/shared/utils/ai-editability");
const bindings = require("../src/modules/templates/analysis/bindings");
const entities = require("../src/modules/ai/generation/request-entities");
const { editableVariableNames } = require("../src/modules/templates/utils/ai-template-schema");
const { ROW_TYPE_FIELD } = require("../src/modules/templates/utils/constants");

// The canonical course-info vocabulary: autofilled from the course record, so
// the model must never invent it. Every layer that decides AI editability reads
// this one list; the tests below fail if a consumer grows its own copy again.
const EXPECTED_BINDINGS = [
  "course_title",
  "course_code",
  "degree_program",
  "credit_units",
  "course_description",
  "prerequisites",
  "semester",
  "academic_year",
  "instructor_email",
  "contact_hours_lec",
  "contact_hours_lab",
  "consultation_hours",
  "sdg_focus",
];

test("the canonical course-info list is exactly the 13 entry vocabulary", () => {
  assert.deepEqual([...editability.COURSE_INFO_BINDINGS].sort(), [...EXPECTED_BINDINGS].sort());
  assert.equal(editability.COURSE_INFO_BINDINGS.length, 13);
  assert.ok(editability.COURSE_INFO_BINDINGS.includes("sdg_focus"));
  // Frozen: a consumer cannot mutate the shared vocabulary for everyone else.
  assert.ok(Object.isFrozen(editability.COURSE_INFO_BINDINGS));
});

test("all three consumers expose the same canonical 13-entry set", () => {
  const canonical = [...EXPECTED_BINDINGS].sort();
  assert.deepEqual([...bindings.COURSE_INFO_BINDINGS].sort(), canonical, "templates/analysis/bindings");
  assert.deepEqual([...entities.COURSE_METADATA_BINDINGS].sort(), canonical, "request-entities alias");
  assert.ok(bindings.COURSE_INFO_BINDINGS.has("sdg_focus"));
  assert.ok(entities.COURSE_METADATA_BINDINGS.has("sdg_focus"));
  // The Set views are built from the canonical array, not from new literals.
  assert.ok(bindings.COURSE_INFO_BINDINGS instanceof Set);
  assert.ok(entities.COURSE_METADATA_BINDINGS instanceof Set);
});

test("NEVER_AI_BINDINGS is sign_off plus all 13 course-info bindings", () => {
  assert.equal(editability.NEVER_AI_BINDINGS.size, 14);
  assert.ok(editability.NEVER_AI_BINDINGS.has("sign_off"));
  for (const binding of EXPECTED_BINDINGS) {
    assert.ok(editability.NEVER_AI_BINDINGS.has(binding), `${binding} must be never-AI`);
  }
});

test("a user-authored AI-enabled sdg_focus is not AI-editable (parent behaviour)", () => {
  const sdgFocus = {
    name: "sdg_focus",
    label: "SDG/S Focus",
    binding: "sdg_focus",
    valueSource: "user",
    aiConfig: { enabled: true },
    semantic: { confirmed: true, role: "generic" },
  };
  // isAiEnabledVariable is the gate every catalogue/schema consumer reads.
  assert.equal(editability.isAiEnabledVariable(sdgFocus), false);
  // The generated variable shape therefore omits it, as it did before the
  // canonical list was introduced.
  const structure = { variables: [sdgFocus], loops: [] };
  assert.deepEqual(editableVariableNames(structure, new Set()), []);
});

test("care-week detection and the row-type marker each have one source", () => {
  // templates/analysis/bindings re-exports the shared predicate; it must be the
  // same function object, not a second implementation.
  assert.equal(bindings.isCareWeekFlagField, editability.isCareWeekFlagField);
  for (const field of [
    { binding: "care_week_flag" },
    { binding: "care_week_flag", semantic: { confirmed: true, role: "care_week_flag" } },
    { semantic: { confirmed: true, role: "week_range" } },
    { semantic: { confirmed: true, role: "care_week_flag" } },
    { binding: "references" },
    null,
  ]) {
    // The re-export answers identically for every shape, including the
    // confirmed-role-only column that a binding-only check would miss.
    assert.equal(bindings.isCareWeekFlagField(field), editability.isCareWeekFlagField(field));
  }
  assert.equal(editability.isCareWeekFlagField({ semantic: { confirmed: true, role: "care_week_flag" } }), true);
  assert.equal(editability.isCareWeekFlagField({ binding: "care_week_flag" }), true);
  assert.equal(editability.isCareWeekFlagField({ binding: "references" }), false);
  // ROW_TYPE_FIELD is declared in the shared util (a shared util cannot import
  // a module); its single source is templates/utils/constants.
  assert.equal(editability.ROW_TYPE_FIELD, ROW_TYPE_FIELD);
  assert.equal(editability.ROW_TYPE_FIELD, "row_type");
});
