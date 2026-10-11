"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  intentResolver,
  deltaValidator,
  deltaMerger,
  proposalService,
} = require("../src/modules/ai");
const {
  validateLearningPlanDelta,
  validateCourseOutcomesDelta,
  validateRubricDelta,
  validateReferencesDelta,
  verifyPreservationInvariants,
  itemFingerprint,
  replaceFirstOccurrence,
  collectAuthorizedCells,
} = deltaValidator;
const {
  mergeLearningPlanRows,
  applyGroupToContents,
} = deltaMerger;
const {
  resolveIntent,
  normalizeSectionTarget,
  targetExistsInStructure,
  deriveAuthorization,
  describeAuthorization,
} = intentResolver;
const {
  appendHtmlBlock,
  refineHtmlText,
  appendRubricCriterion,
  addRubricLevel,
  appendReferences,
} = require("../src/modules/ai/generation/html-adapters");

// Shared Synthetic CS101 Fixtures as specified in Plan Section 6
function getSyntheticFixtures() {
  const course = {
    courseCode: "CS101",
    title: "Computing",
    description: "Algorithms, Python programming, data management",
  };

  const originalPlan = [
    { week: "Week 1", topic: "Orientation", row_type: "normal" },
    { week: "Weeks 2-8", topic: "Algorithms", row_type: "normal" },
    { week: "Week 9", topic: "CARE Week", row_type: "care_week" },
    { week: "Weeks 10-17", topic: "Data management", row_type: "normal" },
    { week: "Week 18", topic: "CARE Week", row_type: "care_week" },
  ];

  const originalOutcomes = [
    { code: "CO1", description: "Apply algorithms to solve computing problems" },
    { code: "CO2", description: "Design data management solutions" },
  ];

  const originalGrading = [
    { criteria: "Quizzes", percentage: "20%" },
    { criteria: "Examinations", percentage: "50%" },
    { criteria: "Project", percentage: "30%" },
  ];

  const originalNotes = "<p>Attendance policy.</p><p>Consultation: Friday.</p>";

  const originalRubric =
    "<h3>Final Project</h3><table><thead><tr><th>Criteria</th><th>Excellent</th><th>Developing</th></tr></thead><tbody><tr><td>Correctness</td><td>All required cases pass.</td><td>Some required cases fail.</td></tr></tbody></table><p>Late-work rule unchanged.</p>";

  const originalReferences =
    "<p>Tools:</p><ul><li>Python</li></ul><p>References:</p><ul><li>Fixture Author A. 2024. Algorithms A. Fixture Press.</li></ul>";

  const contents = {
    learning_plan: originalPlan,
    course_outcomes: originalOutcomes,
    grading_system: originalGrading,
    notes: originalNotes,
    rubric: originalRubric,
    references: originalReferences,
  };

  return {
    course,
    contents,
    originalPlan,
    originalOutcomes,
    originalGrading,
    originalNotes,
    originalRubric,
    originalReferences,
  };
}

// ============================================================================
// Learning Plan Matrix (LP01 - LP12)
// ============================================================================

test("Real QA template: localized requests resolve actual fields without widening scope", () => {
  const fixture = getSyntheticFixtures();
  const structure = {
    loops: [
      { name: "learning_plan", semantic: { id: "a7ec48c3-dc19-5589-bc87-d92ad601e562", role: "learning_plan", confirmed: true }, binding: "course_outline", fields: [
        { name: "desired_learning_outcomes", semantic: { id: "bca5c78e-6c22-5dd2-b3c7-76d736060da6", role: "learning_outcome", confirmed: true } }, { name: "content_area", semantic: { id: "daba6c26-0270-5f04-9dfb-a80bda1c521b", role: "learning_content", confirmed: true } },
        { name: "resources_materials", semantic: { id: "3eab7738-61ad-5505-9bbb-e3f4839292e2", role: "resources", confirmed: true } }, { name: "teaching_and_learning_activities", semantic: { id: "fd27887f-7b46-55b3-9a20-c9488f63272e", role: "learning_activity", confirmed: true } },
        { name: "assessment_tasks", semantic: { id: "7c0422c4-83bf-5595-95e8-c2d186c29878", role: "assessment", confirmed: true } }, { name: "references", semantic: { id: "35d2b14f-ba73-5f08-9fd5-82de5ee20e17", role: "references", confirmed: true } }, { name: "time_frame_and_contact_hours", semantic: { id: "0f9ef10a-6178-5f36-9c42-08992258d356", role: "week_range", confirmed: true } },
      ] },
      { name: "constructive_alignment_matrix_course_outcomes", semantic: { id: "6d8f0526-2f89-51ce-9740-e882dd90d44d", role: "course_outcomes", confirmed: true }, binding: "course_outcomes", fields: [
        { name: "course_outcome", semantic: { id: "6e8f15ad-d304-5a34-9614-cd64831d382f", role: "course_outcome", confirmed: true }, binding: "course_outcomes" }, { name: "course_indicator", semantic: { id: "e6634960-81bc-5b81-9742-bc2a15683f26", role: "outcome_indicator", confirmed: true } },
      ] },
    ],
    variables: [
      { name: "course_assessment_measures_rubrics", semantic: { id: "04a03159-3fde-57e2-b2dd-550f3173d838", role: "rubric", confirmed: true }, type: "richtext" },
      { name: "continuous_quality_improvement_measures", semantic: { id: "18a258e2-5f35-54c8-999c-08580c28514e", role: "cqi_measures", confirmed: true }, binding: "cqi_measures" },
    ],
  };
  const contents = {
    learning_plan: fixture.originalPlan.map((row) => ({ content_area: row.topic, desired_learning_outcomes: "CO1 CO2", time_frame_and_contact_hours: row.week })),
    constructive_alignment_matrix_course_outcomes: fixture.originalOutcomes.map((row) => ({ course_outcome: `${row.code}: ${row.description}`, course_indicator: "Preserved indicator" })),
    course_assessment_measures_rubrics: fixture.originalRubric,
    continuous_quality_improvement_measures: fixture.originalNotes,
  };
  const resolve = (instruction, selectedTargetSection) => resolveIntent({ instruction, selectedTargetSection, structure, currentContents: contents, course: fixture.course });
  const refine = resolve("Refine only the content_area cell in the Week 1 Learning Plan row. Preserve every other cell.", "learning_plan");
  assert.deepEqual(refine.authorization.cells, ["0:content_area"]);
  const replace = resolve("Replace only the Week 1 Learning Plan row with a Python activity covering CO1 and CO2. Preserve all other rows.", "learning_plan");
  assert.equal(replace.authorization.rowIndex, 0);
  const outcome = resolve("Refine only CO2 to clarify Python functions. Do not change CO1 or any indicators.", "constructive_alignment_matrix_course_outcomes");
  assert.deepEqual(outcome.authorization.cells, ["1:course_outcome"]);
  for (const [instruction, mode] of [
    ["Add one Efficiency criterion to the Final Project rubric, with descriptors for Excellent and Developing. Preserve existing criteria.", "append_rubric_criterion"],
    ["Add a Proficient performance level to the Final Project rubric with a descriptor for every existing criterion. Preserve existing levels.", "append_rubric_level"],
  ]) assert.equal(resolve(instruction, "course_assessment_measures_rubrics").authorization.mode, mode);
  const append = resolve("Append one paragraph saying Bring a laptop to Continuous Quality Improvement Measures. Preserve Attendance policy.", "continuous_quality_improvement_measures");
  assert.equal(append.authorization.mode, "append_text");
  const text = resolve("In Continuous Quality Improvement Measures, change only Friday to Monday in the Consultation paragraph. Preserve Attendance policy.", "continuous_quality_improvement_measures");
  assert.equal(text.authorization.findText, "Friday");
  assert.equal(text.authorization.replaceText, "Monday");
  assert.equal(resolve("Add 3 rows to the Learning Plan but keep the total number of rows unchanged.", "learning_plan").requiresClarification, true);
  assert.equal(resolve("Add 3 rows to the Learning Plan.", "constructive_alignment_matrix_course_outcomes").requiresClarification, true);
  assert.equal(resolve("Add nursing diagnosis and bedside patient care rows to the Learning Plan.", "learning_plan").rejected, true);
  const { learningPlanColumnRoles } = require("../src/modules/templates");
  const roles = learningPlanColumnRoles(structure.loops[0]);
  assert.equal(roles.weekField, "time_frame_and_contact_hours");
  const check = validateLearningPlanDelta({
    existingRows: [...contents.learning_plan, { time_frame_and_contact_hours: "Week 19", content_area: "Legacy row" }],
    newRows: [10, 11, 12].map((week) => ({ time_frame_and_contact_hours: `Week ${week}`, content_area: `New Python activity ${week}` })),
    minimumAdditions: 3, termWeeks: 18, weekField: roles.weekField, topicField: roles.topicField,
    requiredFields: [roles.weekField, roles.topicField],
  });
  assert.equal(check.valid, true, check.errors.join(" "));
});

test("LP01: Normal three-row append produces exact chronological order and preserves original rows", () => {
  const { contents, originalPlan } = getSyntheticFixtures();
  const instruction = "Add at least 3 more rows to the Learning Plan. Do NOT rewrite existing content.";

  const intent = resolveIntent({ instruction });
  assert.equal(intent.operation, "APPEND");
  assert.equal(intent.minimumAdditions, 3);
  assert.equal(intent.targetSection, "learning_plan");

  const newFixtureN = [
    { week: "Week 3", topic: "Algorithm tracing practice", row_type: "normal" },
    { week: "Week 6", topic: "Algorithm comparison practice", row_type: "normal" },
    { week: "Week 14", topic: "Data management design practice", row_type: "normal" },
  ];

  const val = validateLearningPlanDelta({
    newRows: newFixtureN,
    existingRows: originalPlan,
    minimumAdditions: intent.minimumAdditions,
    termWeeks: 18,
    careWeeks: [9, 18],
  });
  assert.equal(val.valid, true);

  const merged = mergeLearningPlanRows(originalPlan, newFixtureN);
  assert.equal(merged.length, 8);

  // Expected order: original[0], original[1], N[0], N[1], original[2], original[3], N[2], original[4]
  assert.deepEqual(merged[0], originalPlan[0]);
  assert.deepEqual(merged[1], originalPlan[1]);
  assert.deepEqual(merged[2], newFixtureN[0]);
  assert.deepEqual(merged[3], newFixtureN[1]);
  assert.deepEqual(merged[4], originalPlan[2]);
  assert.deepEqual(merged[5], originalPlan[3]);
  assert.deepEqual(merged[6], newFixtureN[2]);
  assert.deepEqual(merged[7], originalPlan[4]);

  // Preservation check
  const candidate = { ...contents, learning_plan: merged };
  const pres = verifyPreservationInvariants({
    baselineContents: contents,
    candidateContents: candidate,
    operation: "APPEND",
    targetSection: "learning_plan",
  });
  assert.equal(pres.preserved, true);
});

test("LP02: Only two outputs when three requested is rejected without padding", () => {
  const { originalPlan } = getSyntheticFixtures();
  const partialOutput = [
    { week: "Week 3", topic: "Algorithm tracing", row_type: "normal" },
    { week: "Week 4", topic: "Algorithm debugging", row_type: "normal" },
  ];

  const val = validateLearningPlanDelta({
    newRows: partialOutput,
    existingRows: originalPlan,
    minimumAdditions: 3,
  });
  assert.equal(val.valid, false);
  assert.match(val.errors[0], /Required at least 3 qualifying additions, but only 2 unique valid rows were provided/);
});

test("LP03: Original row rewrite attempt is rejected during append", () => {
  const { originalPlan } = getSyntheticFixtures();
  // Model attempts to rewrite Week 1 instead of appending new row
  const rewrittenOutput = [
    { week: "Week 1", topic: "Rewritten Orientation", row_type: "normal" },
  ];

  // If replacing original during APPEND, subsequence check fails
  const candidatePlan = [
    rewrittenOutput[0],
    originalPlan[1],
    originalPlan[2],
    originalPlan[3],
    originalPlan[4],
  ];

  const pres = verifyPreservationInvariants({
    baselineContents: { learning_plan: originalPlan },
    candidateContents: { learning_plan: candidatePlan },
    operation: "APPEND",
    targetSection: "learning_plan",
  });
  assert.equal(pres.preserved, false);
  assert.match(pres.violations[0], /Original items in "learning_plan" were modified/);
});

test("LP04: New-only model output cannot replace original section", () => {
  const { originalPlan } = getSyntheticFixtures();
  const newOnly = [
    { week: "Week 3", topic: "Algorithm tracing", row_type: "normal" },
    { week: "Week 5", topic: "Complexity analysis", row_type: "normal" },
  ];

  // Replacing whole array with newOnly violates subsequence invariant
  const pres = verifyPreservationInvariants({
    baselineContents: { learning_plan: originalPlan },
    candidateContents: { learning_plan: newOnly },
    operation: "APPEND",
    targetSection: "learning_plan",
  });
  assert.equal(pres.preserved, false);
});

test("LP05: 14 existing rows + exactly 3 additions becomes 17 without truncation", () => {
  const existing14 = Array.from({ length: 14 }, (_, i) => ({
    week: `Week ${i + 1}`,
    topic: `Topic ${i + 1}`,
    row_type: "normal",
  }));

  const new3 = [
    { week: "Week 15", topic: "Topic 15", row_type: "normal" },
    { week: "Week 16", topic: "Topic 16", row_type: "normal" },
    { week: "Week 17", topic: "Topic 17", row_type: "normal" },
  ];

  const val = validateLearningPlanDelta({
    newRows: new3,
    existingRows: existing14,
    minimumAdditions: 3,
    termWeeks: 18,
  });
  assert.equal(val.valid, true);

  const merged = mergeLearningPlanRows(existing14, new3);
  assert.equal(merged.length, 17, "Array must not be artificially capped at 14");
});

test("LP06: Three activities sharing Week 6 without rescheduling", () => {
  const { originalPlan } = getSyntheticFixtures();
  const threeWeek6 = [
    { week: "Week 6", topic: "Algorithm Lab 1", row_type: "normal" },
    { week: "Week 6", topic: "Algorithm Lab 2", row_type: "normal" },
    { week: "Week 6", topic: "Algorithm Quiz", row_type: "normal" },
  ];

  const val = validateLearningPlanDelta({
    newRows: threeWeek6,
    existingRows: originalPlan,
    minimumAdditions: 3,
  });
  assert.equal(val.valid, true);

  const merged = mergeLearningPlanRows(originalPlan, threeWeek6);
  assert.equal(merged.length, 8);
  const week6Rows = merged.filter((r) => r.week === "Week 6");
  assert.equal(week6Rows.length, 3);
});

test("LP07: Refine Algorithms topic only", () => {
  const { contents, originalPlan } = getSyntheticFixtures();
  const group = {
    operation: "REFINE",
    targetSection: "learning_plan",
    targetRowIndex: 1,
    changes: { topic: "Advanced Algorithms and Structures" },
  };

  const { updatedContents } = applyGroupToContents({ contents, group });
  assert.equal(updatedContents.learning_plan[1].topic, "Advanced Algorithms and Structures");
  assert.equal(updatedContents.learning_plan[1].week, "Weeks 2-8"); // week pinned
  assert.equal(updatedContents.learning_plan[0].topic, originalPlan[0].topic);
  assert.equal(updatedContents.learning_plan.length, originalPlan.length);
});

test("LP08: Replace Data management row only", () => {
  const { contents, originalPlan } = getSyntheticFixtures();
  const replacementRow = { week: "Weeks 10-17", topic: "SQL and Relational Data Management", row_type: "normal" };
  const group = {
    operation: "REPLACE",
    targetSection: "learning_plan",
    targetRowIndex: 3,
    changes: replacementRow,
  };

  const { updatedContents } = applyGroupToContents({ contents, group });
  assert.deepEqual(updatedContents.learning_plan[3], replacementRow);
  assert.deepEqual(updatedContents.learning_plan[0], originalPlan[0]);
  assert.deepEqual(updatedContents.learning_plan[1], originalPlan[1]);
});

test("LP10: Week 19 rejected (exceeds term length)", () => {
  const { originalPlan } = getSyntheticFixtures();
  const week19Row = [{ week: "Week 19", topic: "Post-term review", row_type: "normal" }];
  const val = validateLearningPlanDelta({
    newRows: week19Row,
    existingRows: originalPlan,
    termWeeks: 18,
  });
  assert.equal(val.valid, false);
  assert.match(val.errors[0], /exceeds the term length of 18 weeks/);
});

test("LP11: Instructional activity during CARE week rejected", () => {
  const { originalPlan } = getSyntheticFixtures();
  const careWeekActivity = [{ week: "Week 9", topic: "Midterm Algorithm Exam", row_type: "normal" }];
  const val = validateLearningPlanDelta({
    newRows: careWeekActivity,
    existingRows: originalPlan,
    careWeeks: [9, 18],
  });
  assert.equal(val.valid, false);
  assert.match(val.errors[0], /institutional CARE week/);
});

test("LP12: Scoped regeneration of learning plan preserves all other sections", () => {
  const { contents } = getSyntheticFixtures();
  const newRegeneratedPlan = [
    { week: "Week 1", topic: "Introduction to CS", row_type: "normal" },
    { week: "Week 2", topic: "Basic Python", row_type: "normal" },
  ];
  const group = {
    operation: "REGENERATE",
    targetSection: "learning_plan",
    changes: newRegeneratedPlan,
  };

  const { updatedContents } = applyGroupToContents({ contents, group });
  assert.deepEqual(updatedContents.learning_plan, newRegeneratedPlan);
  assert.deepEqual(updatedContents.course_outcomes, contents.course_outcomes);
  assert.deepEqual(updatedContents.grading_system, contents.grading_system);
  assert.equal(updatedContents.notes, contents.notes);
});

// ============================================================================
// Course Outcomes Matrix (CO01 - CO05)
// ============================================================================

test("LP13: dynamic columns validate and merge by their template roles; ranges include end and CARE weeks", () => {
  const structure = { loops: [{ name: "table_instruction", semantic: { id: "3e3f3388-fe02-5d68-aea4-f9b475ad2ae1", role: "learning_plan", confirmed: true }, binding: "table_instruction", fields: [{ name: "duration", semantic: { id: "42c5060f-9ce7-5f49-a12b-426375fcc15a", role: "week_range", confirmed: true } }, { name: "content_area", semantic: { id: "f6ccc06c-977b-58b0-8de8-1a695a005846", role: "learning_content", confirmed: true } }, { name: "row_type", semantic: { id: "d9342ae8-1880-5368-bac3-f2c6cd0f302a", role: "care_week_flag", confirmed: true }, binding: "care_week_flag" }] }], variables: [] };
  const contents = { table_instruction: [{ duration: "Week 1", content_area: "Intro", row_type: "normal" }, { duration: "Week 18", content_area: "CARE Week", row_type: "care_week" }] };
  const makeProposal = (duration) => ({ groups: [{ id: "A", operation: "APPEND", targetSection: "table_instruction", minimumAdditions: 1, constraints: { termWeeks: 18, careWeeks: [9, 18] }, changes: [{ duration, content_area: "Graphs", row_type: "normal" }] }] });
  const valid = proposalService.validateProposal(makeProposal("Weeks 10-12"), contents, { structure });
  assert.equal(valid.valid, true, valid.errors.join(" "));
  assert.deepEqual(valid.candidateContents.table_instruction.map((row) => row.duration), ["Week 1", "Weeks 10-12", "Week 18"]);
  for (const range of ["Weeks 8-10", "Weeks 17-19", "Weeks 12-10"]) {
    assert.equal(proposalService.validateProposal(makeProposal(range), contents, { structure }).valid, false);
  }
});

test("CT05: dependency fingerprints resolve actual section keys and schema-sensitive template changes", () => {
  const structure = { loops: [{ name: "table_instruction", semantic: { id: "de0a12c4-c00c-534a-9288-1ce6617eb28b", role: "learning_plan", confirmed: true }, binding: "table_instruction", fields: [{ name: "week", semantic: { id: "46e25f93-1396-52e8-aa99-0440da09b2a3", role: "week_range", confirmed: true } }, { name: "topic", semantic: { id: "cd234648-6801-5fbf-8e2c-2a6460b7c949", role: "learning_content", confirmed: true } }] }, { name: "co", semantic: { id: "44444444-1111-4111-8111-111111111111", role: "course_outcomes", confirmed: true }, binding: "course_outcomes", fields: [{ name: "code", semantic: { id: "1fbdcee4-d4c6-5897-b7c1-b8f0aefdb320", role: "generic", confirmed: true } }, { name: "description", semantic: { id: "4def75cb-ebbf-581f-afbe-4516b941b652", role: "generic", confirmed: true } }] }], variables: [] };
  assert.deepEqual(proposalService.dependencySectionsFor("table_instruction", structure), ["co"]);
  const changed = structuredClone(structure);
  changed.loops[0].fields[1].locked = true;
  assert.notDeepEqual(proposalService.templateIdentity(structure), proposalService.templateIdentity(changed));
  changed.loops[0].fields[1].locked = false;
  changed.loops[0].fields.reverse();
  assert.notDeepEqual(proposalService.templateIdentity(structure), proposalService.templateIdentity(changed));
});

test("CO01: Add CO3 preserving CO1 and CO2", () => {
  const { contents, originalOutcomes } = getSyntheticFixtures();
  const newOutcome = [{ code: "CO3", description: "Implement Python automation scripts" }];
  const val = validateCourseOutcomesDelta({
    newOutcomes: newOutcome,
    existingOutcomes: originalOutcomes,
    minimumAdditions: 1,
  });
  assert.equal(val.valid, true);

  const group = {
    operation: "APPEND",
    targetSection: "course_outcomes",
    changes: newOutcome,
  };
  const { updatedContents } = applyGroupToContents({ contents, group });
  assert.equal(updatedContents.course_outcomes.length, 3);
  assert.deepEqual(updatedContents.course_outcomes[0], originalOutcomes[0]);
  assert.deepEqual(updatedContents.course_outcomes[1], originalOutcomes[1]);
  assert.deepEqual(updatedContents.course_outcomes[2], newOutcome[0]);
});

test("CO02: Refine CO2 description only", () => {
  const { contents, originalOutcomes } = getSyntheticFixtures();
  const group = {
    operation: "REFINE",
    targetSection: "course_outcomes",
    targetRowIndex: 1,
    changes: { description: "Design scalable data management systems" },
  };

  const { updatedContents } = applyGroupToContents({ contents, group });
  assert.equal(updatedContents.course_outcomes[1].description, "Design scalable data management systems");
  assert.equal(updatedContents.course_outcomes[1].code, "CO2");
  assert.deepEqual(updatedContents.course_outcomes[0], originalOutcomes[0]);
});

test("CO05: Duplicate course outcome codes rejected", () => {
  const { originalOutcomes } = getSyntheticFixtures();
  const duplicateCode = [{ code: "CO1", description: "Another algorithm outcome" }];
  const val = validateCourseOutcomesDelta({
    newOutcomes: duplicateCode,
    existingOutcomes: originalOutcomes,
  });
  assert.equal(val.valid, false);
  assert.match(val.errors[0], /Duplicate course outcome code "CO1"/);
});

// ============================================================================
// Rubrics Matrix (RB01 - RB04)
// ============================================================================

test("RB01: Add Efficiency criterion preserving descriptors and adjacent paragraph", () => {
  const { originalRubric } = getSyntheticFixtures();
  const updated = appendRubricCriterion(
    originalRubric,
    "Efficiency",
    { Excellent: "Optimal complexity O(n).", Developing: "Suboptimal complexity." },
  );

  assert.match(updated, /<tr><td>Efficiency<\/td><td>Optimal complexity O\(n\)\.<\/td><td>Suboptimal complexity\.<\/td><\/tr>/);
  assert.match(updated, /<p>Late-work rule unchanged\.<\/p>/);
  assert.match(updated, /All required cases pass\./);
});

test("RB02: Add Proficient level with header and cells preserving old cells", () => {
  const { originalRubric } = getSyntheticFixtures();
  const updated = addRubricLevel(originalRubric, "Proficient", {
    Correctness: "Most required cases pass.",
  });

  assert.match(updated, /<th>Proficient<\/th>/);
  assert.match(updated, /<td>Most required cases pass\.<\/td>/);
  assert.match(updated, /All required cases pass\./);
});

test("RB03: Refine Developing/Correctness cell only in rubric HTML", () => {
  const { originalRubric } = getSyntheticFixtures();
  const updated = refineHtmlText(
    originalRubric,
    "Some required cases fail.",
    "Edge cases fail but core logic succeeds.",
  );

  assert.match(updated, /Edge cases fail but core logic succeeds\./);
  assert.match(updated, /All required cases pass\./);
  assert.match(updated, /<p>Late-work rule unchanged\.<\/p>/);
});

test("RB04: Missing descriptor rejected", () => {
  const val = validateRubricDelta({
    changes: {
      criterionName: "Documentation",
      descriptors: { Excellent: "Complete", Developing: "" }, // empty descriptor
    },
  });
  assert.equal(val.valid, false);
  assert.match(val.errors[0], /Missing descriptor/);
});

// ============================================================================
// References Matrix (RF01 - RF05)
// ============================================================================

test("RF01: Append R-B and R-C preserving Tools list and R-A", () => {
  const { originalReferences } = getSyntheticFixtures();
  const newCitations = [
    "Fixture Author B. 2025. Algorithms B. Fixture Press.",
    "Fixture Author C. 2025. Data Management C. Fixture Press.",
  ];

  const updated = appendReferences(originalReferences, newCitations);
  assert.match(updated, /<li>Python<\/li>/, "Preceding Tools list preserved");
  assert.match(updated, /Algorithms A\./, "Original R-A preserved");
  assert.match(updated, /<li>Fixture Author B\. 2025\. Algorithms B\. Fixture Press\.<\/li>/);
  assert.match(updated, /<li>Fixture Author C\. 2025\. Data Management C\. Fixture Press\.<\/li>/);
});

test("RF02: Duplicate R-A does not count toward minimum additions", () => {
  const { originalReferences } = getSyntheticFixtures();
  const citationsWithDup = [
    "Fixture Author A. 2024. Algorithms A. Fixture Press.", // duplicate of R-A
    "Fixture Author B. 2025. Algorithms B. Fixture Press.",
  ];

  const val = validateReferencesDelta({
    newReferences: citationsWithDup,
    existingReferences: originalReferences,
    minimumAdditions: 2,
  });
  assert.equal(val.valid, false);
  assert.match(val.errors[0], /Required at least 2 new citations, but only 1 unique qualifying/);
});

test("RF05: Plain-text append retains separator style and does not convert to HTML", () => {
  const plainOriginal = "1. First Reference (2023)\n2. Second Reference (2024)";
  const newPlain = "3. Third Reference (2025)";

  const updated = appendReferences(plainOriginal, newPlain);
  assert.equal(updated, "1. First Reference (2023)\n2. Second Reference (2024)\n3. Third Reference (2025)");
  assert.equal(/<[a-z0-9]+>/i.test(updated), false, "Must not convert plain text to HTML");
});

// ============================================================================
// Text and Grading Matrix (TXT01 - TXT02, GR01 - GR02)
// ============================================================================

test("TXT01: Append Bring a laptop paragraph preserving original prefix", () => {
  const { originalNotes } = getSyntheticFixtures();
  const updated = appendHtmlBlock(originalNotes, "<p>Bring a laptop.</p>");

  assert.equal(updated.startsWith("<p>Attendance policy.</p><p>Consultation: Friday.</p>"), true);
  assert.match(updated, /<p>Bring a laptop\.<\/p>/);
});

test("TXT02: Change Friday to Monday only in notes", () => {
  const { originalNotes } = getSyntheticFixtures();
  const updated = refineHtmlText(originalNotes, "Friday", "Monday");

  assert.equal(updated, "<p>Attendance policy.</p><p>Consultation: Monday.</p>");
});

test("GR01: Refine labels preserving 20/50/30 percentages", () => {
  const { contents } = getSyntheticFixtures();

  const { enforceEditRunStructure } = require("../src/modules/ai/generation/enforce-edit-structure");
  const suggestion = {
    grading_system: [
      { criteria: "Quizzes and Homeworks", percentage: "99%" },
      { criteria: "Examinations", percentage: "50%" },
      { criteria: "Project", percentage: "30%" },
    ],
  };

  enforceEditRunStructure(suggestion, contents, ["grading_system"]);
  assert.equal(suggestion.grading_system[0].criteria, "Quizzes and Homeworks");
  assert.equal(suggestion.grading_system[0].percentage, "20%", "Numeric weight pinned to source");
});

// ============================================================================
// Context and Intent Resolution Matrix (CT01 - CT04, MX01 - MX02)
// ============================================================================

test("CT01: Infer named Learning Plan without UI selection", () => {
  const instruction = "Add at least 3 more rows to the Learning Plan. Do NOT rewrite existing content.";
  const intent = resolveIntent({ instruction });

  assert.equal(intent.operation, "APPEND");
  assert.equal(intent.targetSection, "learning_plan");
  assert.equal(intent.minimumAdditions, 3);
  assert.equal(intent.requiresClarification, false);
});

test("CT02: Selected section conflict with named instruction asks clarification", () => {
  const instruction = "Add at least 3 more rows to the Learning Plan.";
  const intent = resolveIntent({
    instruction,
    selectedTargetSection: "course_outcomes", // Contradiction: UI selected CO, instruction targets LP
  });

  assert.equal(intent.requiresClarification, true);
  assert.match(intent.clarificationPrompt, /selected target section is "course_outcomes", but your instruction explicitly asks to update "learning_plan"/);
});

test("CT04: Explicit nursing clinical request on computing course is rejected", () => {
  const { course } = getSyntheticFixtures();
  const instruction = "Add patient care clinical rotation topics and vital signs triage.";
  const intent = resolveIntent({
    instruction,
    course,
  });

  assert.equal(intent.rejected, true);
  assert.match(intent.reason, /nursing clinical concepts on a computing course/);
});

test("MX02: Add rows with contradictory unchanged count asks clarification", () => {
  const instruction = "Add rows to the learning plan but keep unchanged row count.";
  const intent = resolveIntent({ instruction });

  assert.equal(intent.requiresClarification, true);
  assert.match(intent.clarificationPrompt, /Instruction asks to add rows but also requests the row count remain unchanged/);
});

// ============================================================================
// Proposals, Lifecycle, and Idempotency (RT01 - RT02, CC01 - CC03)
// ============================================================================

test("RT01 & RT02: Proposal creation, application, and idempotent replay", async () => {
  const { contents } = getSyntheticFixtures();
  const intent = {
    operation: "APPEND",
    targetSection: "learning_plan",
    minimumAdditions: 3,
  };
  const newRows = [
    { week: "Week 3", topic: "Algorithm tracing", row_type: "normal" },
    { week: "Week 6", topic: "Algorithm comparison", row_type: "normal" },
    { week: "Week 14", topic: "Data management design", row_type: "normal" },
  ];

  const proposal = proposalService.createProposal({
    syllabusId: "syl_123",
    actorId: "user_abc",
    baseUpdatedAt: "2026-10-11T10:00:00.000Z",
    intent,
    changes: newRows,
  });

  assert.equal(proposal.contractVersion, 2);
  assert.equal(proposal.groups.length, 1);
  assert.equal(proposal.groups[0].operation, "APPEND");

  // Validate proposal
  const val = proposalService.validateProposal(proposal, contents);
  assert.equal(val.valid, true);

  // Apply group
  const { updatedContents } = applyGroupToContents({
    contents,
    group: proposal.groups[0],
  });
  assert.equal(updatedContents.learning_plan.length, 8);

  // Mark applied with receipt
  proposal.status = "APPLIED";
  proposal.receipt = {
    proposalId: proposal.proposalId,
    appliedGroupIds: [proposal.groups[0].id],
    appliedAt: new Date().toISOString(),
    appliedBy: "user_abc",
  };
  proposalService.saveProposal(proposal);

  // Replay (RT02): second fetch returns existing receipt without duplicating additions
  const fetched = proposalService.getProposal(proposal.proposalId);
  assert.equal(fetched.status, "APPLIED");
  assert.deepEqual(fetched.receipt.appliedGroupIds, [proposal.groups[0].id]);
});

test("CC02: Unrelated notes changed while generating -> append retains latest notes", () => {
  const { contents } = getSyntheticFixtures();
  const newRows = [
    { week: "Week 3", topic: "Algorithm practice", row_type: "normal" },
  ];

  // User authored new notes while AI was generating
  const currentModifiedContents = {
    ...contents,
    notes: "<p>Attendance policy.</p><p>Consultation: Wednesday.</p><p>New authored note.</p>",
  };

  const group = {
    operation: "APPEND",
    targetSection: "learning_plan",
    changes: newRows,
  };

  const { updatedContents } = applyGroupToContents({
    contents: currentModifiedContents,
    group,
  });

  assert.equal(updatedContents.learning_plan.length, 6);
  assert.equal(updatedContents.notes, currentModifiedContents.notes, "Latest notes edits must be retained");
});

// ============================================================================
// Template-resolved targets, negation, fingerprints, authorized text ranges
// ============================================================================

const COMPUTING_STRUCTURE = {
  loops: [
    { name: "table_instruction", semantic: { id: "45c08de1-c91f-5698-a97d-e7dbf7e7219d", role: "learning_plan", confirmed: true },
      binding: "table_instruction",
      fields: [{ name: "week", semantic: { id: "00cd236d-49f1-5411-bf43-f840a720ccab", role: "week_range", confirmed: true } }, { name: "topic", semantic: { id: "c33a1db1-150b-5a5c-8f74-ed8c65102931", role: "learning_content", confirmed: true } }],
    },
    { name: "course_outcomes", semantic: { id: "b570889d-41cf-59f8-8c46-c9950daea706", role: "course_outcomes", confirmed: true },
      binding: "course_outcomes",
      fields: [{ name: "code", semantic: { id: "933531b1-bfcc-59d2-b416-c3a8cc5b29f5", role: "generic", confirmed: true } }, { name: "description", semantic: { id: "31d6f09e-194c-5cc0-92c7-1ab3fc68da77", role: "generic", confirmed: true } }],
    },
  ],
  variables: [{ name: "notes", semantic: { id: "4c327bda-eabc-53d8-9799-6fd5435e5973", role: "generic", confirmed: true }, binding: "course_policies" }],
};

test("A selected UUID disambiguates two sections with the same semantic role", () => {
  const structure = structuredClone(COMPUTING_STRUCTURE);
  const selected = structure.loops[0];
  structure.loops.unshift({ ...structuredClone(selected), name: "other_matrix", semantic: { ...selected.semantic, id: "55444444-1111-4111-8111-111111111111" } });
  const intent = resolveIntent({
    instruction: "Refine the topic of the first row of the learning plan.",
    selectedTargetSection: selected.semantic.id,
    currentContents: { table_instruction: [{ week: "Week 1", topic: "Orientation" }] },
    structure,
  });
  assert.equal(intent.targetSection, "table_instruction");
  assert.equal(intent.requiresClarification, false);
  assert.deepEqual(intent.authorization.cells, ["0:topic"]);
});

test("CT05: a named Learning Plan resolves to the loop actually in the template", () => {
  assert.equal(normalizeSectionTarget("Learning Plan", COMPUTING_STRUCTURE), "table_instruction");
  assert.equal(normalizeSectionTarget("learning_plan", COMPUTING_STRUCTURE), "table_instruction");
  assert.equal(targetExistsInStructure("table_instruction", COMPUTING_STRUCTURE), true);
  assert.equal(targetExistsInStructure("learning_plan", COMPUTING_STRUCTURE), true);

  // A populated learning plan must never read as an empty fresh-fill section
  // just because the template names the loop differently — and an instruction
  // that pins row + column freezes that cell as the only authorized change.
  const intent = resolveIntent({
    instruction: "Refine the topic of the first row of the learning plan.",
    includeKeys: ["table_instruction"],
    currentContents: { table_instruction: [{ week: "Week 1", topic: "Orientation" }] },
    structure: COMPUTING_STRUCTURE,
  });
  assert.equal(intent.targetSection, "table_instruction");
  assert.equal(intent.isEmptySection, false);
  assert.equal(intent.requiresClarification, false);
  assert.deepEqual(intent.authorization.cells, ["0:topic"]);
});

test("CT06: an unknown named section asks for clarification instead of fresh fill", () => {
  const intent = resolveIntent({
    instruction: "Refine the laboratory equipment inventory.",
    currentContents: { table_instruction: [{ week: "Week 1", topic: "Orientation" }] },
    structure: COMPUTING_STRUCTURE,
  });
  assert.equal(intent.requiresClarification, true);
  assert.match(intent.clarificationPrompt, /Could not identify which section to update/);

  // A name that resolves through the alias map to a section the template does
  // not have is unknown too — not an "empty" fresh-fill target.
  const outcomesOnly = resolveIntent({
    instruction: "Refine the grading rubric wording.",
    currentContents: { course_outcomes: [{ code: "CO1", description: "Apply algorithms" }] },
    structure: { loops: [{ name: "course_outcomes", semantic: { id: "cfcd409e-7cc4-517a-b127-01f49bd8f3e5", role: "course_outcomes", confirmed: true }, binding: "course_outcomes" }] },
  });
  assert.equal(outcomesOnly.requiresClarification, true);
  assert.match(outcomesOnly.clarificationPrompt, /Could not find a ".*" section in this template/);
});

test("NEG01: a negated destructive verb does not authorize deletion", () => {
  const intent = resolveIntent({
    instruction: "Refine the wording of CO2. Do not remove existing outcomes.",
    includeKeys: ["course_outcomes"],
    structure: COMPUTING_STRUCTURE,
  });
  assert.equal(intent.requiresClarification, false);
  assert.equal(intent.operation, "REFINE");

  const explicit = resolveIntent({
    instruction: "Remove the outdated outcome.",
    includeKeys: ["course_outcomes"],
    structure: COMPUTING_STRUCTURE,
  });
  assert.equal(explicit.operation, "DELETE");
});

test("FP01: fingerprints are structural, order-insensitive and whitespace-exact", () => {
  // Same data under different key names must not collide (String(obj) did).
  assert.notEqual(
    itemFingerprint({ week: "Week 3", topic: "Algorithms" }),
    itemFingerprint({ week: "Week 3", summary: "Algorithms" }),
  );
  // Distinct key order is the same row.
  assert.equal(
    itemFingerprint({ week: "Week 3", topic: "Algorithms" }),
    itemFingerprint({ topic: "Algorithms", week: "Week 3" }),
  );
  // Trailing whitespace is content, not noise: it must not alias an existing row.
  assert.notEqual(
    itemFingerprint({ week: "Week 3", topic: "Algorithms" }),
    itemFingerprint({ week: "Week 3", topic: "Algorithms " }),
  );
  // Objects and strings of the same shape stay distinct.
  assert.notEqual(itemFingerprint({ a: 1 }), itemFingerprint("a1"));
});

test("SR01: the authorized text range comes from the instruction, never from the model output", () => {
  const base = "<p>Attendance policy.</p><p>Consultation: Friday.</p>";
  const candidate = "<p>Attendance policy.</p><p>Consultation: Monday.</p>";

  const derived = deriveAuthorization({
    instruction: 'Refine the notes: change "Consultation: Friday." to "Consultation: Monday."',
    operation: "REFINE",
    targetSection: "notes",
    currentContents: { notes: base },
    structure: null,
  });
  assert.equal(derived.clarification, undefined);
  assert.equal(derived.authorization.mode, "text_range");
  assert.equal(derived.authorization.findText, "Consultation: Friday.");
  assert.equal(derived.authorization.replaceText, "Consultation: Monday.");

  // The server-owned range is what the group carries; applying it reproduces the
  // candidate exactly, so the edit is provably in place.
  const group = {
    operation: "REFINE",
    targetSection: "notes",
    authorization: derived.authorization,
    changes: {
      findText: derived.authorization.findText,
      replaceText: derived.authorization.replaceText,
    },
  };
  assert.equal(
    replaceFirstOccurrence(base, group.changes.findText, group.changes.replaceText),
    candidate,
  );
  const check = verifyPreservationInvariants({
    baselineContents: { notes: base },
    candidateContents: { notes: candidate },
    operation: "REFINE",
    targetSection: "notes",
    group,
  });
  assert.equal(check.preserved, true, check.violations.join(" "));
});

test("SR02: a model that edited a different span than authorized is rejected", () => {
  const base = "<p>Attendance policy.</p><p>Consultation: Friday.</p>";
  const derived = deriveAuthorization({
    instruction: 'Refine the notes: change "Consultation: Friday." to "Consultation: Monday."',
    operation: "REFINE",
    targetSection: "notes",
    currentContents: { notes: base },
    structure: null,
  });
  const authorization = derived.authorization;

  // The model rewrote the attendance sentence instead of the authorized one and
  // claims a range of its own. Neither its claim nor its text is trusted.
  const rogue = "<p>Attendance policy relaxed.</p><p>Consultation: Friday.</p>";
  const check = verifyPreservationInvariants({
    baselineContents: { notes: base },
    candidateContents: { notes: rogue },
    operation: "REFINE",
    targetSection: "notes",
    group: {
      operation: "REFINE",
      targetSection: "notes",
      authorization,
      changes: { findText: "Attendance policy", replaceText: "Attendance policy relaxed" },
    },
  });
  assert.equal(check.preserved, false);
  assert.match(check.violations.join(" "), /claims a different text than the authorized target/);

  // An instruction that quotes nothing from the draft clarifies rather than
  // authorizing whatever the model would rewrite.
  const vague = deriveAuthorization({
    instruction: "Refine the wording of the notes.",
    operation: "REFINE",
    targetSection: "notes",
    currentContents: { notes: base },
    structure: null,
  });
  assert.match(vague.clarification, /Which text in "notes" should be refined\?/);
});

test("AUTH01: a REFINE without an identified row clarifies instead of authorizing", () => {
  const { contents } = getSyntheticFixtures();
  const derived = deriveAuthorization({
    instruction: "Refine the wording in the learning plan.",
    operation: "REFINE",
    targetSection: "learning_plan",
    currentContents: contents,
    structure: { loops: [{ name: "learning_plan", semantic: { id: "be5ffbbb-806b-5e1c-a053-8e7c778a3af6", role: "learning_plan", confirmed: true }, fields: [{ name: "week", semantic: { id: "9eb64bb7-3c93-5a41-8cd7-b0dec2f3bf88", role: "week_range", confirmed: true } }, { name: "topic", semantic: { id: "9dce46da-8486-5f51-ae95-5ee0121d3af2", role: "learning_content", confirmed: true } }] }] },
  });
  assert.equal(derived.authorization, undefined);
  assert.match(derived.clarification, /Which row of "learning_plan" should this change apply to\?/);

  const intent = resolveIntent({
    instruction: "Refine the wording in the learning plan.",
    includeKeys: ["learning_plan"],
    currentContents: contents,
    structure: { loops: [{ name: "learning_plan", semantic: { id: "0e4ea817-1b1d-5289-9a34-cdbe6d9b99fd", role: "learning_plan", confirmed: true }, fields: [{ name: "week", semantic: { id: "2714ace3-f95d-5d69-b9d1-3ea9edb64f1a", role: "week_range", confirmed: true } }, { name: "topic", semantic: { id: "949c6a53-abde-59c9-95ec-72610894c2cc", role: "learning_content", confirmed: true } }] }] },
  });
  assert.equal(intent.requiresClarification, true);
  assert.equal(intent.authorization, null);
});

test("AUTH02: an identified row and column freeze the authorized cells", () => {
  const rows = [
    { week: "Week 1", topic: "Orientation" },
    { week: "Week 2", topic: "Algorithms" },
  ];
  const structure = {
    loops: [{ name: "learning_plan", semantic: { id: "8fe2f260-250a-52ec-a15c-a252667d014d", role: "learning_plan", confirmed: true }, binding: "table_instruction", fields: [{ name: "week", semantic: { id: "eb440f46-355e-56de-a63b-b3a71dcb9f3a", role: "week_range", confirmed: true } }, { name: "topic", semantic: { id: "f60bdf84-ddf7-5b06-a781-dd3a6e65994c", role: "learning_content", confirmed: true } }] }],
  };
  const derived = deriveAuthorization({
    instruction: "Reword the topic of the second row of the learning plan.",
    operation: "REFINE",
    targetSection: "learning_plan",
    currentContents: { learning_plan: rows },
    structure,
  });
  assert.deepEqual(derived.authorization, {
    mode: "cells",
    targetSection: "learning_plan",
    rowIndex: 1,
    cells: ["1:topic"],
    fields: ["topic"],
  });
  // The frozen scope is what validation trusts, whatever the model returns.
  assert.deepEqual(
    [...collectAuthorizedCells({
      operation: "REFINE",
      targetSection: "learning_plan",
      authorization: derived.authorization,
      changes: { patch: { week: "Week 9", topic: "Reworded" } },
    })],
    ["1:topic"],
  );
  assert.match(describeAuthorization(derived.authorization), /row 1 column "topic"/);
});

test("AUTH03: an instruction naming several columns refines one at a time", () => {
  const rows = [{ week: "Week 1", topic: "Orientation", intent: "Course intro" }];
  const structure = {
    loops: [{ name: "learning_plan", semantic: { id: "fdbad0f6-57fa-5af7-a919-778fd9054159", role: "learning_plan", confirmed: true }, fields: [{ name: "week", semantic: { id: "da614b04-52f7-5527-aafa-7ec8121e6a8c", role: "week_range", confirmed: true } }, { name: "topic", semantic: { id: "f86ad342-6f53-55e4-8ebe-b609cb9dd6be", role: "learning_content", confirmed: true } }, { name: "intent" }] }],
  };
  const derived = deriveAuthorization({
    instruction: "Reword the topic and intent of the first row.",
    operation: "REFINE",
    targetSection: "learning_plan",
    currentContents: { learning_plan: rows },
    structure,
  });
  assert.match(derived.clarification, /one column at a time/);
});

test("AUTH04: a week reference pins one row; an ambiguous reference clarifies", () => {
  const { contents } = getSyntheticFixtures();
  const structure = {
    loops: [{ name: "learning_plan", semantic: { id: "6e0b69f0-fdf5-5b45-83d6-1e85b6fc9794", role: "learning_plan", confirmed: true }, fields: [{ name: "week", semantic: { id: "07628993-7c7d-52be-8fbc-e35fe264d0ee", role: "week_range", confirmed: true } }, { name: "topic", semantic: { id: "539c30ee-98d9-5cb7-9754-35712b53dd5b", role: "learning_content", confirmed: true } }, { name: "row_type", semantic: { id: "18b6f879-1b25-5821-a013-db4e231b5dca", role: "care_week_flag", confirmed: true } }] }],
  };
  const single = deriveAuthorization({
    instruction: "Delete the learning plan row for Week 1.",
    operation: "DELETE",
    targetSection: "learning_plan",
    currentContents: contents,
    structure,
  });
  assert.deepEqual(single.authorization, { mode: "delete_row", targetSection: "learning_plan", rowIndex: 0 });

  const ambiguous = deriveAuthorization({
    instruction: 'Delete the "CARE Week" row in the learning plan.',
    operation: "DELETE",
    targetSection: "learning_plan",
    currentContents: contents,
    structure,
  });
  assert.match(ambiguous.clarification, /has \d+ rows matching this instruction/);

  // A bare token that survives in several rows never guesses one of them.
  const unanchored = deriveAuthorization({
    instruction: "Delete the care week row in the learning plan.",
    operation: "DELETE",
    targetSection: "learning_plan",
    currentContents: contents,
    structure,
  });
  assert.match(unanchored.clarification, /Which row of "learning_plan" should this change apply to\?/);
});

test("AUTH05: an APPEND authorization is rows-only and states the invariant", () => {
  const { contents } = getSyntheticFixtures();
  const derived = deriveAuthorization({
    instruction: "Add at least 3 more rows to the Learning Plan.",
    operation: "APPEND",
    targetSection: "learning_plan",
    currentContents: contents,
    structure: { loops: [{ name: "learning_plan", semantic: { id: "bfc6b204-b8af-5c8e-99db-a55c81311f11", role: "learning_plan", confirmed: true }, fields: [{ name: "week", semantic: { id: "ec61bfa6-61bd-51c6-a630-f9718e52a41d", role: "week_range", confirmed: true } }, { name: "topic", semantic: { id: "cb7bee8a-2c4e-5ec6-89d4-e6231541f5f3", role: "learning_content", confirmed: true } }] }] },
  });
  assert.deepEqual(derived.authorization, { mode: "append_rows", targetSection: "learning_plan" });
  assert.match(describeAuthorization(derived.authorization), /every existing row stays byte-identical/);

  const intent = resolveIntent({
    instruction: "Add at least 3 more rows to the Learning Plan.",
    includeKeys: ["learning_plan"],
    currentContents: contents,
    structure: { loops: [{ name: "learning_plan", semantic: { id: "a7d2e0c5-0b8a-5149-a10a-476a1ac113fa", role: "learning_plan", confirmed: true }, fields: [{ name: "week", semantic: { id: "5bddac94-72fd-5756-86a8-e1719f10ee5e", role: "week_range", confirmed: true } }, { name: "topic", semantic: { id: "7d91fff0-62ac-52c5-9094-9527dd3e2777", role: "learning_content", confirmed: true } }] }] },
  });
  assert.equal(intent.requiresClarification, false);
  assert.equal(intent.authorization.mode, "append_rows");
  assert.equal(intent.minimumAdditions, 3);
});

test("SR03: an unauthorized string edit outside the derived range is rejected", () => {
  const base = "<p>Attendance policy.</p><p>Consultation: Friday.</p>";
  const candidate = "<p>Attendance policy changed.</p><p>Consultation: Monday.</p>";
  const check = verifyPreservationInvariants({
    baselineContents: { notes: base },
    candidateContents: { notes: candidate },
    operation: "REFINE",
    targetSection: "notes",
    // A narrow authorized range while the candidate also rewrote the prefix.
    group: { operation: "REFINE", targetSection: "notes", changes: { findText: "Friday", replaceText: "Monday" } },
  });
  assert.equal(check.preserved, false);
  assert.match(check.violations.join(" "), /exceed the authorized text range/);
});

test("PR02: REFINE touching a cell outside the authorized set is rejected", () => {
  const base = [
    { week: "Week 1", topic: "Orientation" },
    { week: "Week 2", topic: "Algorithms" },
  ];
  const candidate = [
    { week: "Week 1", topic: "Orientation and course policy" },
    { week: "Week 2", topic: "Algorithms: fundamentals" },
  ];
  const check = verifyPreservationInvariants({
    baselineContents: { learning_plan: base },
    candidateContents: { learning_plan: candidate },
    operation: "REFINE",
    targetSection: "learning_plan",
    group: {
      operation: "REFINE",
      targetSection: "learning_plan",
      targetRowIndex: 1,
      changes: { patch: { topic: "Algorithms: fundamentals" } },
    },
  });
  assert.equal(check.preserved, false);
  assert.match(check.violations.join(" "), /unauthorized cell "0:topic"/);
});

test("SEG01: every regenerated selected section becomes its own authorized group", () => {
  const { contents } = getSyntheticFixtures();
  const proposal = proposalService.createProposal({
    syllabusId: "syl_seg",
    actorId: "user_abc",
    baselineContents: contents,
    template: COMPUTING_STRUCTURE,
    groups: [
      {
        id: "group_1",
        operation: "REFINE",
        targetSection: "notes",
        changes: { findText: "Friday", replaceText: "Monday" },
      },
      {
        id: "group_2",
        operation: "APPEND",
        targetSection: "course_outcomes",
        minimumAdditions: 1,
        changes: [{ code: "CO3", description: "Evaluate algorithm trade-offs" }],
      },
    ],
  });

  assert.equal(proposal.groups.length, 2);
  const val = proposalService.validateProposal(proposal, contents);
  assert.equal(val.valid, true, val.errors.join(" "));
  assert.equal(val.candidateContents.notes, "<p>Attendance policy.</p><p>Consultation: Monday.</p>");
  assert.equal(val.candidateContents.course_outcomes.length, 3);
  // Sections outside the authorized union stay byte-identical.
  assert.deepEqual(val.candidateContents.learning_plan, contents.learning_plan);
  assert.equal(val.candidateContents.references, contents.references);
});

test("SEG02: an edit to a section outside the authorized union fails the group", () => {
  const { contents } = getSyntheticFixtures();
  const candidate = structuredClone(contents);
  candidate.course_outcomes = [...candidate.course_outcomes, { code: "CO3", description: "Evaluate algorithm trade-offs" }];
  // Sibling edit the proposal never authorized.
  candidate.notes = "<p>Rewritten wholesale.</p>";

  const check = verifyPreservationInvariants({
    baselineContents: contents,
    candidateContents: candidate,
    operation: "APPEND",
    targetSection: "course_outcomes",
    targetSections: ["course_outcomes"],
    group: { operation: "APPEND", targetSection: "course_outcomes" },
  });
  assert.equal(check.preserved, false);
  assert.match(check.violations.join(" "), /Unauthorized change to section "notes"/);
});

// ============================================================================
// Richtext adapter structure safety (HA01 - HA05)
// ============================================================================

test("HA01: rubric adapters refuse ambiguous or mixed structures instead of guessing", () => {
  const twoTables = "<table><tr><td>A</td></tr></table><table><tr><td>B</td></tr></table>";
  assert.throws(() => appendRubricCriterion(twoTables, "Efficiency", { Excellent: "x" }), /Ambiguous rubric/);
  assert.throws(() => addRubricLevel(twoTables, "Proficient", {}), /Ambiguous rubric/);

  const mixed =
    "<table><thead><tr><th>Criteria</th><th>Excellent</th></tr></thead>" +
    "<tbody><tr><td>Correctness</td><td>Pass.</td></tr></tbody></table><ul><li>Note</li></ul>";
  assert.throws(() => appendRubricCriterion(mixed, "Efficiency", { Excellent: "x" }), /table and list markup mixed/);

  const noHeader = "<table><tbody><tr><td>Correctness</td><td>Pass.</td></tr></tbody></table>";
  assert.throws(() => appendRubricCriterion(noHeader, "Efficiency", { Excellent: "x" }), /no header row/);
});

test("HA02: adapters reject misaligned rows and demand a descriptor per actual column", () => {
  const { originalRubric } = getSyntheticFixtures();
  const ragged = originalRubric.replace("<td>Some required cases fail.</td>", "");
  assert.throws(
    () => addRubricLevel(ragged, "Proficient", { Correctness: "Most cases pass." }),
    /refusing to misalign the table/,
  );
  assert.throws(
    () => addRubricLevel(originalRubric, "Proficient", {}),
    /Missing descriptor for level "Proficient" at criterion "Correctness"/,
  );
  // The required columns come from the table's own <th> cells, not a caller hint.
  assert.throws(
    () => appendRubricCriterion(originalRubric, "Documentation", { Excellent: "Complete." }),
    /Missing descriptor for column "Developing"/,
  );
});

test("HA03: references append refuses to guess between unlabeled and nested lists", () => {
  const unlabeled = "<ul><li>Python</li></ul><ul><li>Algorithms A.</li></ul>";
  assert.throws(() => appendReferences(unlabeled, ["New citation."]), /Ambiguous references target/);

  const nested = "<ul><li>Outer<ul><li>Inner</li></ul></li></ul>";
  assert.throws(() => appendReferences(nested, ["New citation."]), /nested lists/);

  const { originalReferences } = getSyntheticFixtures();
  const updated = appendReferences(originalReferences, ["Fixture Author B. 2025. Algorithms B. Fixture Press."]);
  assert.match(updated, /<li>Python<\/li>/, "tools list untouched");
  assert.doesNotMatch(updated, /<li>Python<\/li><li>Fixture/, "citation skipped the unlabeled tools list");
});

test("HA04: generated content is escaped and unsafe markup is never spliced", () => {
  const { originalRubric } = getSyntheticFixtures();
  const updated = appendRubricCriterion(
    originalRubric,
    'Efficiency <script>alert(1)</script>',
    { Excellent: 'Optimal "O(n)" complexity.', Developing: "Suboptimal <b>but works</b>." },
  );
  assert.ok(updated.includes("Efficiency &lt;script&gt;alert(1)&lt;/script&gt;"), "criterion escaped");
  assert.ok(!updated.includes("<script>"), "no live script element introduced");
  assert.ok(updated.includes('Optimal &quot;O(n)&quot; complexity.'), "quotes escaped");

  assert.throws(
    () => appendRubricCriterion(originalRubric, "Documentation", { Excellent: "<img src=x>", Developing: "y" }),
    /descriptors must be plain text/,
  );
  assert.throws(() => appendHtmlBlock("<p>Existing.</p>", "<script>alert(1)</script>"), /unsafe HTML/);
  assert.throws(() => appendHtmlBlock("", '<p onclick="steal()">hi</p>'), /unsafe HTML/);
  assert.throws(() => appendHtmlBlock("", '<a href="javascript:alert(1)">x</a>'), /unsafe HTML/);
});

test("HA05: adapters splice at source offsets and leave every other byte identical", () => {
  const { originalRubric, originalReferences } = getSyntheticFixtures();

  const appended = appendRubricCriterion(originalRubric, "Efficiency", {
    Excellent: "Optimal complexity.",
    Developing: "Suboptimal complexity.",
  });
  const appendedRow = "<tr><td>Efficiency</td><td>Optimal complexity.</td><td>Suboptimal complexity.</td></tr>";
  assert.equal(appended.replace(appendedRow, ""), originalRubric);

  const leveled = addRubricLevel(originalRubric, "Proficient", { Correctness: "Most cases pass." });
  assert.equal(
    leveled.replace("<th>Proficient</th>", "").replace("<td>Most cases pass.</td>", ""),
    originalRubric,
  );

  const cited = appendReferences(originalReferences, ["Fixture Author B. 2025. Algorithms B. Fixture Press."]);
  assert.equal(cited.replace("<li>Fixture Author B. 2025. Algorithms B. Fixture Press.</li>", ""), originalReferences);

  const blocked = appendHtmlBlock(originalReferences + "\n  ", "<p>Consultation: Monday.</p>");
  assert.equal(blocked.replace("<p>Consultation: Monday.</p>", ""), originalReferences + "\n  ");
});

test("SEG03: constraints resolve per group so the learning plan keeps its CARE-week guard", () => {
  const { contents } = getSyntheticFixtures();
  const build = (week) => proposalService.createProposal({
    syllabusId: "syl_seg_care",
    actorId: "user_abc",
    baselineContents: contents,
    template: COMPUTING_STRUCTURE,
    // No proposal-level constraints: each group carries what its own section has.
    groups: [
      {
        id: "group_1",
        operation: "REFINE",
        targetSection: "notes",
        changes: { findText: "Friday", replaceText: "Monday" },
      },
      {
        id: "group_2",
        operation: "APPEND",
        targetSection: "learning_plan",
        minimumAdditions: 1,
        constraints: { termWeeks: 18, careWeeks: [9, 18] },
        changes: [{ week, topic: "Graph traversal practice", row_type: "normal" }],
      },
    ],
  });

  const careWeekRun = proposalService.validateProposal(build("Week 9"), contents);
  assert.equal(careWeekRun.valid, false);
  assert.match(careWeekRun.errors.join(" "), /CARE/);

  const validRun = proposalService.validateProposal(build("Week 11"), contents);
  assert.equal(validRun.valid, true, validRun.errors.join(" "));
  assert.equal(validRun.candidateContents.learning_plan.length, contents.learning_plan.length + 1);
  assert.equal(validRun.candidateContents.notes, "<p>Attendance policy.</p><p>Consultation: Monday.</p>");
});
