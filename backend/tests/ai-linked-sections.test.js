"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { detectProjectionDrift, buildLinkedUpdateInstruction } = require("../src/modules/ai/generation/linked-sections");

// Modern templates confirm the section role but leave the column roles generic,
// so these fixtures name columns the way those templates do and rely on the
// content itself to identify the week and prose columns.
const field = name => ({ name, label: name, semantic: { id: name, role: "generic", confirmed: true } });
const loop = (name, role, fields) => ({ name, label: name.replace(/_/g, " "), semantic: { id: name, role, confirmed: true }, fields: fields.map(field) });

const structure = {
  loops: [
    loop("course_outline", "course_outline", ["week_range", "learning_content"]),
    loop("learning_plan", "learning_plan", ["week_range", "learning_content", "learning_activities", "resources", "assessment"]),
  ],
  variables: [],
};

function rows(specs) {
  return specs.map(([weeks, topic], index) => ({
    _rowId: `r${index}`,
    week_range: `<p>${weeks}</p>`,
    learning_content: `<p>${topic}</p>`,
    learning_activities: `<p>Lecture</p>`,
    resources: `<p>Handouts</p>`,
    assessment: `<p>Seat work</p>`,
  }));
}

const outline = rows([["Weeks 1 - 2", "Introduction to qualitative research paradigms"], ["Weeks 3 - 4", "Review of related literature and synthesis"]]);

test("a stale related row is detected by week span, not by row position", () => {
  const plan = rows([
    ["Weeks 1 - 2", "Course orientation, syllabus contract and class standing rules"],
    ["Weeks 3 - 4", "Review of related literature and thematic synthesis of findings"],
  ]);
  const [finding] = detectProjectionDrift({ contents: { course_outline: outline, learning_plan: plan }, structure });
  assert.equal(finding.targetSection, "learning_plan");
  assert.deepEqual(finding.rows.map(row => row.rowId), ["r0"]);
  assert.equal(finding.rows[0].weeks, "Weeks 1-2");
  assert.match(finding.rows[0].topic, /qualitative/);
});

test("rows that describe the same topic are not flagged", () => {
  const plan = rows([
    ["Weeks 1 - 2", "Introduction to qualitative research paradigms and traditions"],
    ["Weeks 3 - 4", "Review of related literature and synthesis of prior studies"],
  ]);
  assert.deepEqual(detectProjectionDrift({ contents: { course_outline: outline, learning_plan: plan }, structure }), []);
});

test("spans one section divides differently are left alone", () => {
  const splitOutline = rows([
    ["Weeks 1 - 2", "Introduction to qualitative research paradigms"],
    ["Weeks 3 - 4", "Review of related literature and synthesis"],
    ["Week 17", "Manuscript drafting"],
    ["Week 18", "Ethics review clearance"],
  ]);
  const combinedPlan = [
    ...rows([
      ["Weeks 1 - 2", "Introduction to qualitative research paradigms"],
      ["Weeks 3 - 4", "Review of related literature and synthesis"],
    ]),
    { _rowId: "r2", week_range: "<p>Weeks 17 - 18</p>", learning_content: "<p>Manuscript drafting and ethics review</p>", learning_activities: "<p>Lecture</p>", resources: "<p>Handouts</p>", assessment: "<p>Seat work</p>" },
  ];
  assert.deepEqual(detectProjectionDrift({ contents: { course_outline: splitOutline, learning_plan: combinedPlan }, structure }), []);
});

test("only a section that actually changed offers an update", () => {
  const plan = rows([["Weeks 1 - 2", "Course orientation, syllabus contract and class standing rules"], ["Weeks 3 - 4", "Review of related literature and synthesis of findings"]]);
  const contents = { course_outline: outline, learning_plan: plan };
  assert.equal(detectProjectionDrift({ contents, structure, changedSections: ["learning_plan"] }).length, 0);
  assert.equal(detectProjectionDrift({ contents, structure, changedSections: ["course_outline"] }).length, 1);
});

test("a split prose column projects nothing", () => {
  const ambiguous = {
    loops: [
      { ...structure.loops[0], fields: [...structure.loops[0].fields, field("notes")] },
      structure.loops[1],
    ],
    variables: [],
  };
  const outlineWithTwoProse = outline.map(row => ({ ...row, notes: row.learning_content }));
  const plan = rows([["Weeks 1 - 2", "Course orientation and class standing rules"], ["Weeks 3 - 4", "Review of related literature"]]);
  assert.deepEqual(detectProjectionDrift({ contents: { course_outline: outlineWithTwoProse, learning_plan: plan }, structure: ambiguous }), []);
});

test("the composed update names the rows and preserves everything beside content", () => {
  const plan = rows([["Weeks 1 - 2", "Course orientation, syllabus contract and class standing rules"], ["Weeks 3 - 4", "Review of related literature"]]);
  const [finding] = detectProjectionDrift({ contents: { course_outline: outline, learning_plan: plan }, structure });
  const instruction = buildLinkedUpdateInstruction({ contents: { course_outline: outline, learning_plan: plan }, structure, finding });
  assert.match(instruction, /Revise the learning plan content of only these rows/);
  assert.match(instruction, /Weeks 1-2: "Introduction to qualitative research paradigms"/);
  assert.doesNotMatch(instruction, /Weeks 3-4:/);
  assert.match(instruction, /preserve the week range, SDG focus line/);
});
