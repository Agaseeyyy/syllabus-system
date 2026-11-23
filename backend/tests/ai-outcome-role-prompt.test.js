"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { getSyllabusPrompt, getRevisionPrompt, buildTopicOutcomeRoleRule, buildTopicOutcomeFormatRule } = require("../src/modules/ai/llm/prompts");

// Template roles are the contract. A topic-outcome column carries the
// "learning_outcome" role (the DLO column on the active template); CO statements
// and codes live in "course_outcome"/"outcome_code" columns and alignment tables.
function structureWithRoles({
  dloName = "desired_learning_outcomes",
  dloLabel = "Desired Learning Outcomes",
  planName = "learning_plan",
  planLabel = "Learning Plan",
} = {}) {
  return {
    variables: [],
    loops: [
      {
        name: "course_outcomes",
        label: "Course Outcomes",
        semantic: { confirmed: true, role: "course_outcomes" },
        fields: [
          { name: "course_outcome", label: "Course Outcome", semantic: { confirmed: true, role: "course_outcome" } },
        ],
      },
      {
        name: "alignment_assessment_tasks",
        label: "Alignment of Assessment Tasks",
        semantic: { confirmed: true, role: "alignment" },
        fields: [
          { name: "course_objective", label: "Course Objective", semantic: { confirmed: true, role: "course_outcome" } },
        ],
      },
      {
        name: planName,
        label: planLabel,
        semantic: { confirmed: true, role: "learning_plan" },
        fields: [
          { name: dloName, label: dloLabel, semantic: { confirmed: true, role: "learning_outcome" } },
          { name: "content_area", label: "Content Area", semantic: { confirmed: true, role: "learning_content" } },
        ],
      },
    ],
  };
}

function baseArgs(structure, extra = {}) {
  return {
    curriculumContext: {
      weeks: 18,
      yearLevel: 3,
      programs: [{ name: "BS Computer Science" }],
      courseCode: "IT 101",
      courseTitle: "Introduction to Computing",
      semester: "1st Semester",
    },
    courseTitle: "Introduction to Computing",
    courseDescription: "Computing fundamentals, data representation and problem solving.",
    courseCode: "IT 101",
    currentContents: {},
    instruction: "",
    contextSections: {
      course_outcomes: [
        { course_outcome: "CO1: Explain computing fundamentals." },
        { course_outcome: "CO2: Apply problem-solving principles." },
      ],
    },
    structure,
    lockedFields: {},
    ...extra,
  };
}

test("topic-outcome prompt uses the role-driven topic-level rule, not verbatim CO copying", () => {
  const prompt = getSyllabusPrompt(baseArgs(structureWithRoles()));
  assert.match(prompt, /COURSE OUTCOME ALIGNMENT & ASSESSMENT RULES \(STRICT\)/);
  assert.match(prompt, /TOPIC-OUTCOME FIELDS ARE NOT ALIGNMENT CELLS/);
  assert.match(prompt, /template role "learning_outcome"/);
  assert.match(prompt, /measurable, topic-level outcomes/);
  assert.match(prompt, /Do NOT copy, prefix, or restate Course Outcome codes or statements/);
  // Old mis-scoped rules are gone: DLO is no longer named as an alignment field,
  // the verbatim-CO-copy demand is scoped away, and "learning-plan outcomes" no
  // longer appears in the authoritative-context guidance.
  assert.doesNotMatch(prompt, /VERBATIM STATEMENTS FOR FORMATIVE TASKS/);
  assert.doesNotMatch(prompt, /any table containing fields like/);
  assert.doesNotMatch(prompt, /learning-plan outcomes/);
});

test("course-outcome and alignment cells still require the exact CO statement and codes", () => {
  const prompt = getSyllabusPrompt(baseArgs(structureWithRoles()));
  assert.match(prompt, /VERBATIM STATEMENTS \(CO\/ALIGNMENT CELLS ONLY\)/);
  assert.match(prompt, /EXACT, VERBATIM statement/);
  assert.match(prompt, /CO1: Explain computing fundamentals\./);
  assert.match(prompt, /GROUPED CO CODES FOR MILESTONE TASKS IN AN ALIGNMENT CELL/);
  // Genuine CO/alignment targets are discovered from their semantic roles.
  assert.match(prompt, /"alignment_assessment_tasks"/);
  assert.match(prompt, /"course_objective"/);
  assert.match(prompt, /NO PHANTOM OUTCOMES/);
  assert.match(prompt, /FULL COVERAGE/);
});

test("renaming the column and section label does not change the role-driven rule", () => {
  const structure = structureWithRoles({ dloName: "weekly_goal", dloLabel: "Weekly Goal", planName: "weekly_block", planLabel: "Weekly Block" });
  const prompt = getSyllabusPrompt(baseArgs(structure));
  assert.match(prompt, /TOPIC-OUTCOME FIELDS ARE NOT ALIGNMENT CELLS/);
  assert.match(prompt, /template role "learning_outcome"/);
  assert.match(prompt, /"weekly_goal"/); // discovered by role from the catalog
  assert.doesNotMatch(prompt, /desired_learning_outcomes/); // no fixed column label
  assert.doesNotMatch(prompt, /VERBATIM STATEMENTS FOR FORMATIVE TASKS/);
});

test("milestone rows in a topic-outcome field do not require CO codes", () => {
  const prompt = getSyllabusPrompt(baseArgs(structureWithRoles()));
  assert.match(prompt, /Milestone rows in a topic-outcome column: write topic-level milestone outcomes/);
  assert.match(prompt, /Do NOT put CO codes, grouped CO code lists, or CO statements in the topic-outcome cell/);
  assert.match(prompt, /unless the template explicitly marks that column as a course-outcome\/alignment field/);
  assert.match(prompt, /This code-list rule is for alignment cells only — never for a topic-outcome column/);
});

test("edit/revision prompt carries the same role-driven rule", () => {
  const args = baseArgs(structureWithRoles(), {
    oldSyllabusContents: { course_outcomes: [{ course_outcome: "CO1: Explain computing fundamentals." }] },
    includeKeys: ["learning_plan"],
    instruction: "Improve the learning plan wording.",
  });
  const prompt = getRevisionPrompt(args);
  assert.match(prompt, /TOPIC-OUTCOME FIELDS ARE NOT ALIGNMENT CELLS/);
  assert.match(prompt, /template role "learning_outcome"/);
  assert.match(prompt, /Do NOT copy, prefix, or restate Course Outcome codes or statements/);
  assert.doesNotMatch(prompt, /VERBATIM STATEMENTS FOR FORMATIVE TASKS/);
});

test("bounded operation prompts import the same shared role rule", () => {
  const rule = buildTopicOutcomeRoleRule(structureWithRoles());
  assert.match(rule, /TOPIC-OUTCOME FIELDS ARE NOT ALIGNMENT CELLS/);
  assert.match(rule, /template role "learning_outcome"/);
  const root = path.resolve(__dirname, "..", "src", "modules", "ai", "generation");
  for (const file of ["operation-planner.js", "operation-run.js"]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(source, /buildTopicOutcomeRoleRule\(structure\)/, `${file} must apply the shared role rule`);
  }
});

test("topic-outcome format rule asks for one unnumbered outcome per line and keeps the §97 no-CO rule", () => {
  const structure = structureWithRoles();
  const formatRule = buildTopicOutcomeFormatRule(structure);
  assert.match(formatRule, /TOPIC-OUTCOME LIST FORMAT/);
  assert.match(formatRule, /ONE measurable outcome per line or paragraph/);
  assert.match(formatRule, /NO manual numbering/);
  assert.match(formatRule, /"1\."/);
  assert.match(formatRule, /"1\)"/);
  assert.match(formatRule, /"\(1\)"/);
  assert.match(formatRule, /server renders two or more outcomes as a numbered ordered list/);
  assert.match(formatRule, /"desired_learning_outcomes"/); // discovered by role

  // The §97 no-CO contract is untouched and still present in the same prompt.
  const roleRule = buildTopicOutcomeRoleRule(structure);
  assert.match(roleRule, /Do NOT copy, prefix, or restate Course Outcome codes or statements/);
  const prompt = getSyllabusPrompt(baseArgs(structure));
  assert.match(prompt, /TOPIC-OUTCOME LIST FORMAT/);
  assert.match(prompt, /TOPIC-OUTCOME FIELDS ARE NOT ALIGNMENT CELLS/);
});

test("revision and bounded operation prompts carry the §98 format rule", () => {
  const structure = structureWithRoles();
  const revision = getRevisionPrompt(baseArgs(structure, {
    oldSyllabusContents: { course_outcomes: [{ course_outcome: "CO1: Explain computing fundamentals." }] },
    includeKeys: ["learning_plan"],
    instruction: "Improve the learning plan wording.",
  }));
  assert.match(revision, /TOPIC-OUTCOME LIST FORMAT/);
  assert.match(revision, /NO manual numbering/);
  assert.match(revision, /Do NOT copy, prefix, or restate Course Outcome codes or statements/);

  const root = path.resolve(__dirname, "..", "src", "modules", "ai", "generation");
  for (const file of ["operation-planner.js", "operation-run.js"]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(source, /buildTopicOutcomeFormatRule\(structure\)/, `${file} must apply the shared format rule`);
  }
});
