"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  getSystemPrompt,
  getSyllabusPrompt,
  getRevisionPrompt,
  buildWeek1OrientationRule,
  buildTopicOutcomeRoleRule,
  buildTopicOutcomeFormatRule,
} = require("../src/modules/ai/llm/prompts");

function structureWithRoles({ planName = "learning_plan", planLabel = "Learning Plan", weekName = "time_frame", topicName = "content_area" } = {}) {
  return {
    variables: [],
    loops: [
      {
        name: planName,
        label: planLabel,
        semantic: { confirmed: true, role: "learning_plan" },
        fields: [
          { name: weekName, label: "Time Frame", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
          { name: topicName, label: "Content Area", binding: "learning_content", semantic: { confirmed: true, role: "learning_content" } },
          { name: "desired_learning_outcomes", label: "Desired Learning Outcomes", semantic: { confirmed: true, role: "learning_outcome" } },
          { name: "references", label: "References", binding: "references", semantic: { confirmed: true, role: "references" } },
        ],
      },
    ],
  };
}

function baseArgs(structure, extra = {}) {
  return {
    curriculumContext: { weeks: 18, yearLevel: 3, programs: [{ name: "BS Information Technology" }], courseCode: "IT 101", courseTitle: "Introduction to Computing", semester: "1st Semester" },
    courseTitle: "Introduction to Computing",
    courseDescription: "This course provides an overview of the computing industry and the Information Technology profession.",
    courseCode: "IT 101",
    currentContents: {},
    instruction: "",
    contextSections: {},
    structure,
    lockedFields: {},
    ...extra,
  };
}

const NO_UNCONDITIONAL_INTRO = [
  /first introductory topic for the course/i,
  /AND the introductory topic for the course in Week 1/i,
  /Course Orientation and Introduction to Programming/i,
  /Development environment and first program/i,
];

test("shared Week-1 rule is evidence-based and role-driven", () => {
  const rule = buildWeek1OrientationRule(structureWithRoles());
  assert.match(rule, /WEEK 1 ORIENTATION CONTRACT/);
  assert.match(rule, /MUST contain course orientation/);
  assert.match(rule, /ONLY IF the Course Description explicitly names an introductory topic/);
  assert.match(rule, /silent or ambiguous[\s\S]*orientation only[\s\S]*academic content begins at Week 2/);
  assert.match(rule, /Do NOT move or copy any Week 2 or later topic into Week 1/);
  assert.match(rule, /discovered by template role \(here: "learning_plan"\)/);
  for (const pattern of NO_UNCONDITIONAL_INTRO) assert.doesNotMatch(rule, pattern);
});

test("all three prompt builders carry the evidence-based rule and no unconditional intro", () => {
  const structure = structureWithRoles();
  const args = baseArgs(structure);
  const prompts = {
    system: getSystemPrompt({ ...args, jsonShapeGuide: "- topic fields", currentYear: 2026 }),
    syllabus: getSyllabusPrompt(args),
    revision: getRevisionPrompt(baseArgs(structure, { oldSyllabusContents: { learning_plan: [] }, instruction: "Improve wording." })),
  };
  for (const [name, prompt] of Object.entries(prompts)) {
    assert.match(prompt, /WEEK 1 ORIENTATION CONTRACT/, `${name} prompt must carry the shared rule`);
    assert.match(prompt, /ONLY IF the Course Description explicitly names an introductory topic/, `${name}`);
    for (const pattern of NO_UNCONDITIONAL_INTRO) assert.doesNotMatch(prompt, pattern, `${name} must not carry ${pattern}`);
  }
  // The worked example is an orientation-only illustration, not a Week-1 mandate.
  assert.match(prompts.system, /<p><strong>Course Orientation<\/strong><\/p>/);
});

test("§97 and §98 rules survive intact in the same prompts", () => {
  const structure = structureWithRoles();
  const syllabus = getSyllabusPrompt(baseArgs(structure, {
    contextSections: { course_outcomes: [{ course_outcome: "CO1: Explain computing fundamentals." }] },
  }));
  assert.match(syllabus, /TOPIC-OUTCOME FIELDS ARE NOT ALIGNMENT CELLS/);
  assert.match(syllabus, /Do NOT copy, prefix, or restate Course Outcome codes or statements/);
  assert.match(syllabus, /TOPIC-OUTCOME LIST FORMAT/);
  assert.match(syllabus, /server renders two or more outcomes as a numbered ordered list/);
  // Shared builders still work standalone for the bounded operation prompts.
  assert.match(buildTopicOutcomeRoleRule(structure), /TOPIC-OUTCOME FIELDS ARE NOT ALIGNMENT CELLS/);
  assert.match(buildTopicOutcomeFormatRule(structure), /TOPIC-OUTCOME LIST FORMAT/);
});

test("renaming the loop and column labels does not change the Week-1 rule", () => {
  const structure = structureWithRoles({ planName: "weekly_block", planLabel: "Weekly Block", weekName: "range", topicName: "topics" });
  const rule = buildWeek1OrientationRule(structure);
  assert.match(rule, /discovered by template role \(here: "weekly_block"\)/);
  assert.doesNotMatch(rule, /"learning_plan"/);
  const prompt = getSyllabusPrompt(baseArgs(structure));
  assert.match(prompt, /WEEK 1 ORIENTATION CONTRACT/);
  assert.doesNotMatch(prompt, /"learning_plan"/);
});

test("chunk scheduled-blocks stage and operation prompts carry the Week-1 contract", () => {
  const root = path.resolve(__dirname, "..", "src", "modules", "ai", "generation");
  const chunked = fs.readFileSync(path.join(root, "generate-chunked.js"), "utf8");
  assert.match(chunked, /buildWeek1OrientationRule\?\.\(structure\)/, "scheduled-blocks stage prompt must carry the shared rule");
  for (const file of ["operation-planner.js", "operation-run.js"]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(source, /buildWeek1OrientationRule\?\.\(structure, \{ mode: "preserve" \}\)/, `${file} must preserve Week 1`);
  }
  const preserve = buildWeek1OrientationRule(structureWithRoles(), { mode: "preserve" });
  assert.match(preserve, /WEEK 1 ORIENTATION PRESERVATION/);
  assert.match(preserve, /Keep an existing Week 1 orientation row byte-for-byte/);
});

test("guard is wired into the single proposal choke point", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "..", "src", "modules", "ai", "generation", "fresh-generation-proposal.js"), "utf8");
  assert.match(source, /enforceWeek1Orientation\(\{ suggestion, structure, courseDescription, instruction \}\)/);
  const service = fs.readFileSync(path.resolve(__dirname, "..", "src", "modules", "ai", "ai.service.js"), "utf8");
  assert.equal((service.match(/courseDescription: effectiveCourseDescription, citationRequest/g) ?? []).length >= 3, true);
});
