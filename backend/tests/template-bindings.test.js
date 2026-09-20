const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeBinding,
  isCareWeekFlagField,
} = require("../src/modules/templates/analysis/bindings");
const {
  getLoopArrayBounds,
  editableLoopFields,
  editableLoops,
} = require("../src/modules/templates/utils/ai-template-schema");
const {
  applyCourseMetadataToContents,
} = require("../src/modules/templates/structure/course-metadata");
const {
  prefillSelectedProgramOutcomesInContents,
} = require("../src/modules/templates/structure/program-outcomes");

const META = {
  course: {
    title: "Enterprise Coding and Code Practices",
    courseCode: "IT4113",
    units: 3,
    classes: [
      { type: "LECTURE", hours: 18 },
      { type: "LAB", hours: 54 },
    ],
  },
  curriculum: {
    courseDescription: "A course about practices.",
    prerequisites: "IT316",
    program: { name: "BSIT" },
    instructors: [{ name: "A", email: "a@x.edu", title: "Instructor" }],
  },
  semester: "1st Semester",
  academicYear: "2026-2027",
  yearLevel: 3,
};

test("normalizeBinding keeps canonical and dotted bindings, drops unknown", () => {
  assert.equal(normalizeBinding(" Course_Title ", "v1"), "course_title");
  assert.equal(normalizeBinding("course.instructors.names", "v2"), "course.instructors.names");
  assert.equal(normalizeBinding("totally_made_up_role", "v3"), undefined);
  assert.equal(normalizeBinding("", "v4"), undefined);
  assert.equal(normalizeBinding(undefined, "v5"), undefined);
});

test("care-week detection is binding-only (name guess deleted in Phase 5)", () => {
  assert.equal(isCareWeekFlagField({ binding: "care_week_flag", name: "week_mode" }), true);
  assert.equal(isCareWeekFlagField({ name: "show_care_week" }), false);
  assert.equal(isCareWeekFlagField({ name: "topics" }), false);

  const loop = {
    name: "weekly_plan",
    fields: [
      { name: "topics" },
      { name: "care_marker", binding: "care_week_flag" },
    ],
  };
  assert.deepEqual(
    editableLoopFields(loop).map((f) => f.name),
    ["topics"],
  );
  const [mapped] = editableLoops({ variables: [], loops: [loop] }, new Set());
  assert.equal(mapped.supportsCareWeek, true);

  // Legacy shape: an unbound show_care_week column no longer toggles the
  // capability — the loop must be re-analyzed so the classifier binds it.
  const legacy = {
    name: "weekly_plan_legacy",
    fields: [{ name: "topics" }, { name: "show_care_week" }],
  };
  const [legacyMapped] = editableLoops({ variables: [], loops: [legacy] }, new Set());
  assert.equal(legacyMapped.supportsCareWeek, false);
});

test("loop row bounds come from bindings, not loop names", () => {
  const bounds = (loop) => getLoopArrayBounds(loop, {});
  assert.deepEqual(bounds({ name: "reading_list", binding: "references", fields: [{ name: "title" }] }), {
    minItems: 15,
    maxItems: 25,
  });
  assert.deepEqual(bounds({ name: "deliverables", binding: "course_requirements", fields: [{ name: "item" }] }), {
    minItems: 1,
    maxItems: 6,
  });
  const co = bounds({ name: "outcome_rows", binding: "course_outcomes", fields: [{ name: "text" }] });
  assert.ok(co.minItems >= 2 && co.maxItems >= 15);
  assert.deepEqual(bounds({ name: "matrix", binding: "program_outcomes", fields: [{ name: "text" }] }), {
    minItems: 1,
    maxItems: 12,
  });
});

test("unbound loops take neutral bounds, never a name guess (Phase 5)", () => {
  const warnings = [];
  const original = console.warn;
  console.warn = (msg) => warnings.push(String(msg));
  try {
    assert.deepEqual(getLoopArrayBounds({ name: "suggested_references", fields: [{ name: "c" }] }, {}), {
      minItems: 1,
      maxItems: 40,
    });
    assert.deepEqual(getLoopArrayBounds({ name: "course_outcome_matrix", fields: [{ name: "c" }] }, {}), {
      minItems: 1,
      maxItems: 40,
    });
  } finally {
    console.warn = original;
  }
  assert.deepEqual(warnings, [], "no binding fallback may fire");
});

test("course metadata autofill resolves variables by binding, not by name", () => {
  const structure = {
    variables: [
      { name: "banner_line_one", binding: "course_title" },
      { name: "odd_hours_cell", binding: "contact_hours_lec" },
      // Metadata-looking names WITHOUT a binding stay empty: the name-pattern
      // dictionary was deleted in Phase 5, so only a validator issue or
      // re-analysis can assign the role.
      { name: "course_title", binding: "user_input" },
    ],
    loops: [],
  };
  const contents = applyCourseMetadataToContents({}, structure, META);
  assert.equal(contents.banner_line_one, META.course.title);
  assert.equal(contents.odd_hours_cell, "18");
  assert.equal(contents.course_title, "");
});

test("PO prefill anchors a fully locked matrix via field binding", () => {
  const structure = {
    variables: [{ name: "pos_block", binding: "program_outcomes" }],
    loops: [
      {
        name: "po_matrix",
        fields: [
          { name: "po_anchor", locked: true, binding: "program_outcomes" },
          { name: "pi_text", locked: true },
        ],
      },
    ],
  };
  const contents = prefillSelectedProgramOutcomesInContents(
    { po_matrix: [{ po_anchor: "PO1: old", pi_text: "PI 1: old" }] },
    structure,
    ["Be able to do X", "Be able to do Y"],
  );
  assert.equal(contents.pos_block, "PO1: Be able to do X\nPO2: Be able to do Y");
  assert.deepEqual(
    contents.po_matrix.map((row) => row.po_anchor),
    ["PO1: Be able to do X", "PO2: Be able to do Y"],
  );
});
