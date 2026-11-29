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
const proposalService = require("../src/modules/ai/generation/proposal-service");
const { persistFreshGenerationProposal } = require("../src/modules/ai/generation/fresh-generation-proposal");

const realProposalService = {
  createProposal: proposalService.createProposal,
  validateProposal: proposalService.validateProposal,
  persistProposal: proposalService.persistProposal,
};
test.before(() => {
  proposalService.createProposal = (args) => ({ proposalId: "proposal_week1_test", ...args });
  proposalService.validateProposal = () => ({ valid: true, errors: [] });
  proposalService.persistProposal = async (proposal) => proposal;
});
test.after(() => Object.assign(proposalService, realProposalService));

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

const EXPLICIT_WEEK1 =
  "Create the learning plan for this course. For Week 1, explicitly include GAD policy (Gender and Development) and Responsible Use of AI as topics. " +
  "Add measurable outcomes for gender-responsive and inclusive research practices and for responsible AI use. Use a formal academic tone and concise topic phrasing.";

test("shared Week-1 rule requires orientation and treats explicit instructor topics as authoritative", () => {
  const rule = buildWeek1OrientationRule(structureWithRoles());
  assert.match(rule, /WEEK 1 ORIENTATION CONTRACT/);
  assert.match(rule, /MUST contain course orientation/);
  assert.match(rule, /explicitly requests Week 1 topics or outcomes/);
  assert.match(rule, /MUST be included in Week 1 even when the Course Description is silent/);
  assert.match(rule, /never omit, relocate, or repair them/);
  assert.match(rule, /A Course-Description-named introductory topic is optional, not mandatory/);
  assert.match(rule, /Do NOT move or copy any Week 2 or later topic into Week 1/);
  assert.match(rule, /do not invent topics to pad Week 1/);
  assert.match(rule, /NAMED-WEEK CONFINEMENT/);
  assert.match(rule, /stays in that week/);
  assert.match(rule, /do not spread it to later weeks/);
  assert.match(rule, /discovered by template role \(here: "learning_plan"\)/);
  assert.doesNotMatch(rule, /orientation only/i);
  assert.doesNotMatch(rule, /ONLY IF the Course Description explicitly names an introductory topic/);
  for (const pattern of NO_UNCONDITIONAL_INTRO) assert.doesNotMatch(rule, pattern);
});

test("all three prompt builders carry the explicit-topic rule and no unconditional intro", () => {
  const structure = structureWithRoles();
  const args = baseArgs(structure);
  const prompts = {
    system: getSystemPrompt({ ...args, jsonShapeGuide: "- topic fields", currentYear: 2026 }),
    syllabus: getSyllabusPrompt(args),
    revision: getRevisionPrompt(baseArgs(structure, { oldSyllabusContents: { learning_plan: [] }, instruction: "Improve wording." })),
  };
  for (const [name, prompt] of Object.entries(prompts)) {
    assert.match(prompt, /WEEK 1 ORIENTATION CONTRACT/, `${name} prompt must carry the shared rule`);
    assert.match(prompt, /MUST contain course orientation/, `${name}`);
    assert.match(prompt, /explicitly requests Week 1 topics or outcomes/, `${name}`);
    assert.match(prompt, /even when the Course Description is silent/, `${name}`);
    assert.match(prompt, /NAMED-WEEK CONFINEMENT/, `${name}`);
    for (const pattern of NO_UNCONDITIONAL_INTRO) assert.doesNotMatch(prompt, pattern, `${name} must not carry ${pattern}`);
  }
  // The worked example is an orientation-only illustration, not a Week-1 mandate.
  assert.match(prompts.system, /<p><strong>Course Orientation<\/strong><\/p>/);
});

test("authorized cross-cutting themes honor explicit named-week confinement", () => {
  const prompt = getSyllabusPrompt(baseArgs(structureWithRoles(), {
    requestedConcepts: ["GAD", "Responsible Use of AI"],
    instruction: "For Week 1 only, include GAD and Responsible Use of AI.",
  }));
  assert.match(prompt, /AUTHORIZED CROSS-CUTTING THEMES/);
  assert.match(prompt, /AUTHORIZED CROSS-CUTTING THEMES FOR Week 1 ONLY/);
  assert.match(prompt, /Do NOT add them to any other week/);
  assert.doesNotMatch(prompt, /cell of each affected week/,
    "the scoped branch replaces the generic each-affected-week instruction");
  const inclusive = getSyllabusPrompt(baseArgs(structureWithRoles(), {
    requestedConcepts: ["GAD", "Responsible Use of AI"],
    instruction: "For Week 1, include GAD and Responsible Use of AI.",
  }));
  assert.match(inclusive, /NAMED-WEEK TARGET/);
  assert.match(inclusive, /Later weeks may also integrate it/);
  assert.doesNotMatch(inclusive, /AUTHORIZED CROSS-CUTTING THEMES FOR Week 1 ONLY/);
  const broad = getSyllabusPrompt(baseArgs(structureWithRoles(), {
    requestedConcepts: ["GAD"],
    instruction: "Integrate GAD across the course.",
  }));
  assert.match(broad, /NAMED-WEEK TARGET/);
  assert.match(broad, /Later weeks may also integrate it/);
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

test("chunk scheduled-blocks stage and operation prompts carry the Week-1 policy", () => {
  const root = path.resolve(__dirname, "..", "src", "modules", "ai", "generation");
  const chunked = fs.readFileSync(path.join(root, "generate-chunked.js"), "utf8");
  assert.match(chunked, /buildWeek1OrientationRule\?\.\(structure\)/, "scheduled-blocks stage prompt must carry the shared rule");
  assert.doesNotMatch(chunked, /enforceWeek1BeforePlanning/, "the chunked path must not rewrite Week 1 deterministically");
  for (const file of ["operation-planner.js", "operation-run.js"]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(source, /buildWeek1OrientationRule\?\.\(structure, \{ mode: "preserve" \}\)/, `${file} must preserve Week 1`);
  }
  const preserve = buildWeek1OrientationRule(structureWithRoles(), { mode: "preserve" });
  assert.match(preserve, /WEEK 1 ORIENTATION PRESERVATION/);
  assert.match(preserve, /Week 1 MUST continue to contain course orientation/);
  assert.match(preserve, /Keep an existing Week 1 orientation row byte-for-byte/);
  assert.match(preserve, /explicitly requests Week 1 topics or outcomes/);
  assert.match(preserve, /even when the Course Description is silent/);
  assert.match(preserve, /never omit, relocate, or repair them/);
  assert.match(preserve, /optional, not mandatory/);
  assert.match(preserve, /Never move or copy any Week 2 or later topic into Week 1/);
  assert.match(preserve, /NAMED-WEEK CONFINEMENT/);
  assert.match(preserve, /do not spread it to later weeks/);
});

test("no deterministic Week-1 guard is wired into generation or the proposal path", () => {
  const root = path.resolve(__dirname, "..", "src", "modules", "ai");
  for (const file of ["ai.service.js", "generation/generate-chunked.js", "generation/fresh-generation-proposal.js"]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(source, /week1-orientation-guard|enforceWeek1Orientation|week1_repaired|week1Orientation/, `${file} must not rewrite Week 1`);
  }
  // Empty Week 1 is covered by the prompt contract and the existing
  // generated-cell validation; it is never repaired in place.
  assert.match(buildWeek1OrientationRule(structureWithRoles()), /MUST contain course orientation/);
});

test("a Week-1 suggestion with GAD and Responsible Use of AI is preserved through the proposal path", async () => {
  const structure = structureWithRoles();
  const week1Content = "<p><strong>Course Orientation, GAD Policy, and Responsible Use of AI</strong></p>" +
    "<ul>" +
    "<li>Institutional vision, mission, goals and objectives (VMG/VMGO)</li>" +
    "<li>Course overview, requirements, grading system and classroom policies</li>" +
    "<li>Gender and Development (GAD) policy and gender-responsive research practice</li>" +
    "<li>Responsible use of artificial intelligence (AI) in academic work</li>" +
    "</ul>";
  const week1Outcomes = "<ol>" +
    "<li>Analyze gender-responsive and inclusive research practices.</li>" +
    "<li>Evaluate responsible AI use in academic work.</li>" +
    "</ol>";
  const week2 = {
    time_frame: "Week 2",
    content_area: "<p><strong>Research Ethics</strong></p><ul><li>Informed consent</li></ul>",
    desired_learning_outcomes: "<ol><li>Explain informed consent.</li></ol>",
    references: "",
  };
  const suggestion = {
    learning_plan: [
      { time_frame: "Week 1", content_area: week1Content, desired_learning_outcomes: week1Outcomes, references: "" },
      week2,
    ],
  };
  const proposal = await persistFreshGenerationProposal({
    suggestion,
    structure,
    currentContents: { learning_plan: [] },
    instruction: EXPLICIT_WEEK1,
    syllabusId: "syllabus_week1_test",
    actorId: "user_qa",
    baseUpdatedAt: "2026-11-29T00:00:00.000Z",
    standardsRevision: "rev_test",
  });
  const group = proposal.groups.find((candidate) => candidate.targetSection === "learning_plan");
  assert.ok(group, "the learning plan group survives");
  assert.equal(group.changes[0].content_area, week1Content, "GAD and Responsible Use of AI are not stripped");
  assert.equal(group.changes[0].desired_learning_outcomes, week1Outcomes, "measurable outcomes are not rewritten");
  assert.equal(group.metadata.week1Orientation, undefined, "no Week-1 repair metadata is emitted");
  assert.equal(JSON.stringify(group.changes[1]), JSON.stringify(week2), "Week 2 is untouched");
});
