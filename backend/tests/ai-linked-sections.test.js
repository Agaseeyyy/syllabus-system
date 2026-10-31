"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { detectLinkedDrift, buildLinkedUpdateInstruction, validateRelatedPairs, counterpartCandidates, mentionCandidates, validateMentionPairs } = require("../src/modules/ai/generation/linked-sections");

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

// Real outline rows carry no stable row ID, so the rows here do not either:
// correspondence is addressed by week span.
function rows(specs) {
  return specs.map(([weeks, topic]) => ({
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
  const [finding] = detectLinkedDrift({ contents: { course_outline: outline, learning_plan: plan }, structure });
  assert.equal(finding.action, "update_detail");
  assert.equal(finding.targetSection, "learning_plan");
  assert.deepEqual(finding.rows.map(row => row.label), ["Weeks 1-2"]);
  assert.match(finding.rows[0].topic, /qualitative/);
});

test("rows that describe the same topic are not flagged", () => {
  const plan = rows([
    ["Weeks 1 - 2", "Introduction to qualitative research paradigms and traditions"],
    ["Weeks 3 - 4", "Review of related literature and synthesis of prior studies"],
  ]);
  assert.deepEqual(detectLinkedDrift({ contents: { course_outline: outline, learning_plan: plan }, structure }), []);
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
    { week_range: "<p>Weeks 17 - 18</p>", learning_content: "<p>Manuscript drafting and ethics review</p>", learning_activities: "<p>Lecture</p>", resources: "<p>Handouts</p>", assessment: "<p>Seat work</p>" },
  ];
  assert.deepEqual(detectLinkedDrift({ contents: { course_outline: splitOutline, learning_plan: combinedPlan }, structure }), []);
});

test("the changed side decides which section is offered an update", () => {
  const plan = rows([["Weeks 1 - 2", "Course orientation, syllabus contract and class standing rules"], ["Weeks 3 - 4", "Review of related literature and synthesis of findings"]]);
  const contents = { course_outline: outline, learning_plan: plan };
  const fromOutline = detectLinkedDrift({ contents, structure, changedSections: ["course_outline"] });
  assert.equal(fromOutline.length, 1);
  assert.equal(fromOutline[0].action, "update_detail");
  assert.equal(fromOutline[0].targetSection, "learning_plan");
  const fromPlan = detectLinkedDrift({ contents, structure, changedSections: ["learning_plan"] });
  assert.equal(fromPlan.length, 1);
  assert.equal(fromPlan[0].action, "update_summary");
  assert.equal(fromPlan[0].targetSection, "course_outline");
  const unrelated = detectLinkedDrift({ contents, structure, changedSections: ["course_outcomes"] });
  assert.equal(unrelated.length, 0);
});

test("a plan edit offers a retitled outline topic, quoting the plan's own text", () => {
  const plan = rows([["Weeks 1 - 2", "Grounded theory coding and intercoder reliability"], ["Weeks 3 - 4", "Review of related literature and synthesis"]]);
  const contents = { course_outline: outline, learning_plan: plan };
  const [finding] = detectLinkedDrift({ contents, structure, changedSections: ["learning_plan"] });
  const instruction = buildLinkedUpdateInstruction({ finding });
  assert.match(instruction, /Retitle the course outline topic of only these rows/);
  assert.match(instruction, /Weeks 1-2: "Grounded theory coding and intercoder reliability"/);
  assert.match(instruction, /short topic label rather than a paragraph/);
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
  assert.deepEqual(detectLinkedDrift({ contents: { course_outline: outlineWithTwoProse, learning_plan: plan }, structure: ambiguous }), []);
});

test("the composed update names the rows and preserves everything beside content", () => {
  const plan = rows([["Weeks 1 - 2", "Course orientation, syllabus contract and class standing rules"], ["Weeks 3 - 4", "Review of related literature"]]);
  const [finding] = detectLinkedDrift({ contents: { course_outline: outline, learning_plan: plan }, structure });
  const instruction = buildLinkedUpdateInstruction({ contents: { course_outline: outline, learning_plan: plan }, structure, finding });
  assert.match(instruction, /Revise the learning plan content of only these rows/);
  assert.match(instruction, /Weeks 1-2: "Introduction to qualitative research paradigms"/);
  assert.doesNotMatch(instruction, /Weeks 3-4:/);
  assert.match(instruction, /preserve the week range, SDG focus line/);
});

// The grading table names what it grades inside parentheses; the requirements
// name the same artifacts in their own column. Roles drive the relation, as in
// the real templates.
const composed = {
  loops: [
    { name: "course_requirements", label: "Course Requirements", semantic: { id: "r", role: "course_requirements", confirmed: true },
      fields: [
        { name: "grading_period", label: "Period", semantic: { id: "p", role: "requirement_period", confirmed: true } },
        { name: "project_tasks", label: "Tasks", semantic: { id: "t", role: "requirement_tasks", confirmed: true } },
      ] },
    { name: "grading_system", label: "Grading System", semantic: { id: "g", role: "grading_system", confirmed: true },
      fields: [
        { name: "criteria", label: "Criteria", semantic: { id: "c", role: "grading_criteria", confirmed: true } },
        { name: "percentage", label: "Percentage", semantic: { id: "pc", role: "grading_percentage", confirmed: true } },
      ] },
  ],
  variables: [],
};

const requirements = [
  { grading_period: "Midterm", project_tasks: "<p>Midterm Project: a literature review of ten articles</p>" },
  { grading_period: "Final Term", project_tasks: "<p>Final Project: a review of another ten works</p>" },
];
const criteria = [
  { criteria: "<p>Class Standing (Attendance, Learning Exercises, Participation)</p>", percentage: "50%" },
  { criteria: "<p>Examination (Midterm Examination Rubric, Final Examination Rubric)</p>", percentage: "30%" },
  { criteria: "<p>Project (Midterm Project Rubric, Final Project Rubric)</p>", percentage: "20%" },
  { criteria: "<p>TOTAL</p>", percentage: "100%" },
];

test("a renamed requirement leaves a stale mention in the grading criteria", () => {
  const renamed = [{ ...requirements[0], project_tasks: "<p>Midterm Project Proposal: a literature review of ten articles</p>" }, requirements[1]];
  const findings = detectLinkedDrift({
    contents: { course_requirements: renamed, grading_system: criteria },
    structure: composed,
    changedSections: ["course_requirements"],
  });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].action, "rename_mention");
  assert.equal(findings[0].targetSection, "grading_system");
  assert.deepEqual(findings[0].rows, [{ label: "Midterm Project Rubric", topic: "Midterm Project Proposal Rubric" }]);
  const instruction = buildLinkedUpdateInstruction({ finding: findings[0] });
  assert.match(instruction, /"Midterm Project Rubric" becomes "Midterm Project Proposal Rubric"/);
  assert.match(instruction, /Keep every other word, criterion, percentage and row unchanged/);
});

test("exam rubrics and unchanged names are not flagged", () => {
  assert.deepEqual(detectLinkedDrift({
    contents: { course_requirements: requirements, grading_system: criteria },
    structure: composed,
  }), []);
  const renamed = [{ ...requirements[0], project_tasks: "<p>Midterm Project Proposal: a review</p>" }, requirements[1]];
  const findings = detectLinkedDrift({ contents: { course_requirements: renamed, grading_system: criteria }, structure: composed });
  assert.deepEqual(findings.flatMap(finding => finding.rows.map(row => row.label)), ["Midterm Project Rubric"]);
});

// A pair the operations call proposes may split the summary into one row per
// detailed week. The validator accepts it only for the summary side, because
// the detail is what carries per-week text.
const splitContents = {
  course_outline: rows([
    ["Weeks 2 - 3", "Research paradigms and design"],
    ["Weeks 4 - 5", "Instrumentation and data collection"],
  ]),
  learning_plan: rows([
    ["Week 2", "Grounded theory coding procedures and open coding practice"],
    ["Week 3", "Intercoder reliability checks and thematic saturation review"],
    ["Weeks 4 - 5", "Instrumentation and data collection"],
  ]),
};

test("a proposed split becomes an offer with one row per detailed week", () => {
  const [finding] = validateRelatedPairs({
    pairs: [{ targetSection: "course_outline", sourceWeeks: ["Week 2", "Week 3"], targetWeeks: ["Weeks 2-3"] }],
    contents: splitContents,
    structure,
    changedSections: ["learning_plan"],
  });
  assert.equal(finding.action, "update_summary");
  assert.equal(finding.splitRows.length, 2);
  assert.deepEqual(finding.sourceWeeks, ["Week 2", "Week 3"]);
  const instruction = buildLinkedUpdateInstruction({ finding });
  assert.match(instruction, /Split the course outline row for Weeks 2-3 into 2 rows/);
  assert.match(instruction, /Week 2: "Grounded theory coding procedures/);
});

test("the detail side is never asked to split from a summary", () => {
  const findings = validateRelatedPairs({
    pairs: [{ targetSection: "learning_plan", sourceWeeks: ["Weeks 2-3"], targetWeeks: ["Week 2", "Week 3"] }],
    contents: splitContents,
    structure,
    changedSections: ["course_outline"],
  });
  assert.deepEqual(findings, []);
});

test("merging rows back into one is not offered", () => {
  const merged = {
    course_outline: rows([
      ["Week 2", "Research paradigms"],
      ["Week 3", "Research ethics"],
      ["Weeks 4 - 5", "Instrumentation and data collection"],
    ]),
    learning_plan: rows([
      ["Weeks 2 - 3", "Grounded theory coding procedures and intercoder reliability"],
      ["Weeks 4 - 5", "Instrumentation and data collection"],
    ]),
  };
  const findings = validateRelatedPairs({
    pairs: [{ targetSection: "course_outline", sourceWeeks: ["Weeks 2-3"], targetWeeks: ["Week 2", "Week 3"] }],
    contents: merged,
    structure,
    changedSections: ["learning_plan"],
  });
  assert.deepEqual(findings, []);
});

test("sections without confirmed learning roles are not recognized", () => {
  const unconfirmed = {
    loops: structure.loops.map(loop => ({ ...loop, semantic: { ...loop.semantic, confirmed: false } })),
    variables: [],
  };
  const content = {
    course_outline: rows([["Weeks 2 - 3", "Research paradigms"], ["Weeks 4 - 5", "Instrumentation"]]),
    learning_plan: rows([["Weeks 2 - 3", "Grounded theory coding"], ["Weeks 4 - 5", "Instrumentation"]]),
  };
  assert.deepEqual(detectLinkedDrift({ contents: content, structure: unconfirmed }), []);
  assert.deepEqual(validateRelatedPairs({
    pairs: [{ targetSection: "learning_plan", sourceWeeks: ["Weeks 2-3"], targetWeeks: ["Weeks 2-3"] }],
    contents: content,
    structure: unconfirmed,
    changedSections: ["course_outline"],
  }), []);
});

test("duplicate week labels suppress the offer instead of repeating a label", () => {
  const duplicate = {
    course_outline: rows([
      ["Week 1", "Course orientation and research overview"],
      ["Week 1", "Research ethics and academic integrity"],
      ["Weeks 4 - 5", "Instrumentation and data collection"],
    ]),
    learning_plan: rows([
      ["Week 1", "Grounded theory coding procedures and open coding practice"],
      ["Weeks 4 - 5", "Instrumentation and data collection"],
    ]),
  };
  const findings = detectLinkedDrift({ contents: duplicate, structure });
  assert.ok(findings.length > 0);
  for (const finding of findings) {
    const labels = finding.rows.map(row => row.label);
    assert.equal(new Set(labels).size, labels.length, "a finding never repeats a week label");
  }
});

test("the offer quotes the topic, never the bibliography", () => {
  const withRefs = {
    course_outline: rows([["Weeks 2 - 3", "Research paradigms and design"], ["Weeks 4 - 5", "Instrumentation"]]),
    learning_plan: rows([
      ["Week 2", "Grounded theory coding procedures and open coding practice"],
      ["Week 3", "Intercoder reliability checks and thematic saturation review"],
    ]).map((row, index) => index === 0
      ? { ...row, references: "<p>Creswell, J. W. (2023). Research design: Qualitative, quantitative, and mixed methods approaches (6th ed.). SAGE Publications.</p>" }
      : row),
  };
  const [finding] = validateRelatedPairs({
    pairs: [{ targetSection: "course_outline", sourceWeeks: ["Week 2", "Week 3"], targetWeeks: ["Weeks 2-3"] }],
    contents: withRefs,
    structure,
    changedSections: ["learning_plan"],
  });
  assert.match(finding.rows[0].topic, /Grounded theory coding/);
  assert.doesNotMatch(finding.rows[0].topic, /Creswell/);
});

test("overlapping counterpart rows become the closed candidate set", () => {
  const before = {
    course_outline: rows([["Weeks 2 - 3", "Research paradigms"], ["Weeks 4 - 5", "Instrumentation"]]),
    learning_plan: rows([["Weeks 2 - 3", "Original combined topic"], ["Weeks 4 - 5", "Instrumentation"]]),
  };
  const after = {
    course_outline: before.course_outline,
    learning_plan: rows([["Week 2", "Grounded theory coding"], ["Week 3", "Intercoder reliability"], ["Weeks 4 - 5", "Instrumentation"]]),
  };
  const { candidates, changed } = counterpartCandidates({ before, after, structure, changedSections: ["learning_plan"] });
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].targetSection, "course_outline");
  assert.deepEqual(candidates[0].rows.map(row => row.label), ["Weeks 2-3"]);
  assert.match(candidates[0].rows[0].text, /Research paradigms/);
  assert.deepEqual(changed.map(row => row.label), ["Week 2", "Week 3"]);
  assert.match(changed[0].text, /Grounded theory/);
});

// Activity wording: the plan names activities, the grading table names them too.
const activityStructure = {
  loops: [
    { name: "learning_plan", label: "Learning Plan", semantic: { id: "lp", role: "learning_plan", confirmed: true },
      fields: [
        { name: "week", label: "Week", semantic: { id: "w", role: "week_range", confirmed: true } },
        { name: "content_area", label: "Content", semantic: { id: "c", role: "learning_content", confirmed: true } },
        { name: "assessment_tasks", label: "Assessment", semantic: { id: "a", role: "assessment", confirmed: true } },
      ] },
    { name: "grading_system", label: "Grading System", semantic: { id: "g", role: "grading_system", confirmed: true },
      fields: [
        { name: "criteria", label: "Criteria", semantic: { id: "cr", role: "grading_criteria", confirmed: true } },
        { name: "percentage", label: "Percentage", semantic: { id: "pc", role: "grading_percentage", confirmed: true } },
      ] },
  ],
  variables: [],
};

const activityRows = assessment => [
  { week: "Week 2", content_area: "Research problem", assessment_tasks: assessment },
  { week: "Week 3", content_area: "Literature review", assessment_tasks: "Quiz" },
];

test("a renamed activity makes its criterion a candidate", () => {
  const before = { learning_plan: activityRows("Research title proposal, learning exercises"), grading_system: criteria };
  const after = { learning_plan: activityRows("Research title proposal, guided exercises"), grading_system: criteria };
  const { candidates, changed } = mentionCandidates({ before, after, structure: activityStructure, changedSections: ["learning_plan"] });
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].targetSection, "grading_system");
  assert.match(candidates[0].rows[0].text, /Learning Exercises/);
  assert.match(changed[0].text, /guided exercises/);
});

test("a wording pair is accepted only when both sides exist", () => {
  const contents = { learning_plan: activityRows("Research title proposal, guided exercises"), grading_system: criteria };
  const [finding] = validateMentionPairs({
    pairs: [{ targetSection: "grading_system", from: "Learning Exercises", to: "Guided Exercises" }],
    contents, structure: activityStructure, sourceSection: "learning_plan",
  });
  assert.equal(finding.action, "rename_mention");
  assert.deepEqual(finding.rows, [{ label: "Learning Exercises", topic: "Guided Exercises" }]);
  assert.match(buildLinkedUpdateInstruction({ finding }), /replace only these mentions/);

  assert.deepEqual(validateMentionPairs({
    pairs: [{ targetSection: "grading_system", from: "Learning Exercises", to: "Invented Exercises" }],
    contents, structure: activityStructure, sourceSection: "learning_plan",
  }), []);
  const withAttendance = { learning_plan: activityRows("Attendance, research title proposal, guided exercises"), grading_system: criteria };
  assert.deepEqual(validateMentionPairs({
    pairs: [{ targetSection: "grading_system", from: "Attendance", to: "Guided Exercises" }],
    contents: withAttendance, structure: activityStructure, sourceSection: "learning_plan",
  }), [], "an activity that still exists is never renamed");
});

// Alignment rows name the same assessments the plan runs.
const alignmentStructure = {
  loops: [
    ...activityStructure.loops,
    { name: "alignment_summary_assessment", label: "Alignment Of Course Outcomes With Summary Assessment Tasks",
      semantic: { id: "al", role: "alignment", confirmed: true },
      fields: [
        { name: "objective", label: "Course Objective", semantic: { id: "o", role: "course_outcome", confirmed: true } },
        { name: "task", label: "Summative Task", semantic: { id: "t", role: "assessment", confirmed: true } },
      ] },
  ],
  variables: [],
};
const alignmentRows = [
  { objective: "CO1", task: "Midterm Project" },
  { objective: "CO2", task: "Final Project" },
];

test("an alignment row that still names the old activity becomes a candidate", () => {
  const before = {
    learning_plan: activityRows("Midterm Project (Literature Review)"),
    grading_system: criteria,
    alignment_summary_assessment: alignmentRows,
  };
  const after = {
    learning_plan: activityRows("Final Research Paper (Literature Review)"),
    grading_system: criteria,
    alignment_summary_assessment: alignmentRows,
  };
  const { candidates } = mentionCandidates({ before, after, structure: alignmentStructure, changedSections: ["learning_plan"] });
  const alignment = candidates.find(candidate => candidate.targetSection === "alignment_summary_assessment");
  assert.ok(alignment, "the alignment section is offered");
  assert.deepEqual(alignment.rows.map(row => row.text), ["Midterm Project", "Final Project"]);
});

test("a wording pair into the alignment task column is validated the same way", () => {
  const contents = {
    learning_plan: activityRows("Final Research Paper (Literature Review)"),
    grading_system: criteria,
    alignment_summary_assessment: alignmentRows,
  };
  const [finding] = validateMentionPairs({
    pairs: [{ targetSection: "alignment_summary_assessment", from: "Midterm Project", to: "Final Research Paper" }],
    contents, structure: alignmentStructure, sourceSection: "learning_plan",
  });
  assert.equal(finding.action, "rename_mention");
  assert.match(finding.targetLabel, /Alignment/);
  assert.deepEqual(validateMentionPairs({
    pairs: [{ targetSection: "alignment_summary_assessment", from: "Midterm Project", to: "Invented Paper" }],
    contents, structure: alignmentStructure, sourceSection: "learning_plan",
  }), []);
});
