"use strict";

// P0 + P1 fix gate for explicitly requested cross-cutting themes and LP->outline
// reprojection. Role-driven, no theme lexicon; all model calls are stubbed.

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  extractRequestedConcepts,
  isExplicitSdgRequest,
} = require("../src/modules/ai/generation/requested-concepts");
const { extractRequestFacts } = require("../src/modules/ai/generation/request-facts");
const { resolveInterpretation } = require("../src/modules/ai/generation/request-interpretation");
const { isFreeOfInstructionBleed } = require("../src/modules/ai/references/catalog-search-tool");
const { scrubInstructionBleed } = require("../src/modules/ai/guard/instruction-scrub");
const { getSyllabusPrompt, getRevisionPrompt, hasExplicitWeekExclusivity } = require("../src/modules/ai/llm/prompts");
const { invalidPlanPrompt, resolveOperationScopes } = require("../src/modules/ai/generation/operation-planner");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { reprojectOutlineWeeks } = require("../src/modules/ai/generation/outline-reprojection");
const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");

const GAD = "Integrate GAD (Gender and Development) perspectives into the learning plan without changing existing topics.";
const RAI = "Add responsible AI use and AI ethics to the learning plan without changing existing topics.";
const NATURAL = "Make the syllabus gender-responsive and include responsible AI practices.";
const SDG_ONLY = "add topic sdgs for the content area, do not change already existing topics there";
const COURSE_TEXT = "it 101 introduction to computing computer systems hardware software data representation operating systems networks databases information security ethical and societal impacts laboratory";

// ---------------------------------------------------------------------------
// Requested-concept fact — P0-1
// ---------------------------------------------------------------------------

test("concepts: explicit GAD / responsible-AI / natural phrasing are extracted with provenance", () => {
  const gad = extractRequestedConcepts(GAD);
  assert.ok(gad.some(c => /^GAD$/i.test(c)), `GAD acronym expected, got ${JSON.stringify(gad)}`);
  assert.ok(gad.some(c => /gender and development/i.test(c)));
  const rai = extractRequestedConcepts(RAI);
  assert.ok(rai.some(c => /responsible ai use/i.test(c)), JSON.stringify(rai));
  assert.ok(rai.some(c => /ai ethics/i.test(c)), JSON.stringify(rai));
  const natural = extractRequestedConcepts(NATURAL);
  assert.ok(natural.some(c => /gender-responsive/i.test(c)), JSON.stringify(natural));
  assert.ok(natural.some(c => /responsible ai practices/i.test(c)), JSON.stringify(natural));
});

test("concepts: trailing 'as topics' does not become part of the theme phrase", () => {
  const instruction = "For Week 1, explicitly include GAD policy (Gender and Development) and Responsible Use of AI as topics.";
  const concepts = extractRequestedConcepts(instruction);
  assert.ok(concepts.some(c => /^Responsible Use of AI$/i.test(c)), JSON.stringify(concepts));
  assert.equal(concepts.some(c => /\bas topics?$/i.test(c)), false, JSON.stringify(concepts));
});

test("concepts: a brand-new theme is recognized structurally (no hardcoded list)", () => {
  const concepts = extractRequestedConcepts("Integrate Universal Design for Learning perspectives into the plan.");
  assert.ok(concepts.some(c => /universal design for learning/i.test(c)), JSON.stringify(concepts));
  assert.deepEqual(extractRequestedConcepts(""), []);
});

test("concepts: SDG-metadata requests are not prose themes", () => {
  assert.equal(isExplicitSdgRequest(SDG_ONLY), true);
  assert.equal(isExplicitSdgRequest(GAD), false);
  assert.equal(isExplicitSdgRequest(RAI), false);
  const concepts = extractRequestedConcepts(SDG_ONLY);
  assert.equal(concepts.some(c => /sdg/i.test(c)), false, JSON.stringify(concepts));
});

test("facts: requestedConcepts and sdgRequest travel in the request-facts payload", () => {
  const structure = { loops: [], variables: [] };
  const facts = extractRequestFacts({ instruction: GAD, interpretation: resolveInterpretation({ raw: null, instruction: GAD }),
    structure, currentContents: {}, sections: [], targetKeys: [], explicitSections: [] });
  assert.ok(facts.requestedConcepts.some(c => /GAD/i.test(c)));
  assert.equal(facts.sdgRequest, false);
  const sdgFacts = extractRequestFacts({ instruction: SDG_ONLY, interpretation: resolveInterpretation({ raw: null, instruction: SDG_ONLY }),
    structure, currentContents: {}, sections: [], targetKeys: [], explicitSections: [] });
  assert.equal(sdgFacts.sdgRequest, true);
});

// ---------------------------------------------------------------------------
// Scrubber — P0-2
// ---------------------------------------------------------------------------

test("scrubber: an authorized GAD line survives, an unrelated bleed is still dropped", () => {
  assert.equal(isFreeOfInstructionBleed("Introduction to Gender and Development (GAD) in computing", GAD, COURSE_TEXT), false,
    "without an allowlist the GAD line is still scrubbed (legacy behavior)");
  assert.equal(isFreeOfInstructionBleed("Introduction to Gender and Development (GAD) in computing", GAD, COURSE_TEXT, extractRequestedConcepts(GAD)), true,
    "an explicitly requested theme is retained");
  assert.equal(isFreeOfInstructionBleed("perspectives on stellar navigation", GAD, COURSE_TEXT, extractRequestedConcepts(GAD)), false,
    "unrelated instruction-only vocabulary is still removed");
});

test("scrubber: caller forwards authorized concepts to the row filter", () => {
  const result = { learning_plan: [
    { content_area: "Orientation\nIntroduction to Gender and Development (GAD) in computing" },
    { content_area: "Orientation\nperspectives on stellar navigation" },
  ] };
  scrubInstructionBleed(result, GAD, COURSE_TEXT, "test", extractRequestedConcepts(GAD));
  assert.match(result.learning_plan[0].content_area, /Gender and Development/);
  assert.doesNotMatch(result.learning_plan[1].content_area, /stellar/);
});

test("scrubber: one-line HTML drops only the bleed bullet, not the whole cell", () => {
  const html = "<p><strong>Research Process</strong></p><ul><li>Research process phases</li><li>Perspectives on stellar navigation</li><li>Ethics and privacy</li></ul>";
  const result = { learning_plan: [{ content_area: html }] };
  scrubInstructionBleed(result, GAD, COURSE_TEXT, "test", extractRequestedConcepts(GAD));
  const scrubbed = result.learning_plan[0].content_area;
  assert.match(scrubbed, /Research process phases/);
  assert.match(scrubbed, /Ethics and privacy/);
  assert.match(scrubbed, /<li>Research process phases<\/li>/);
  assert.doesNotMatch(scrubbed, /stellar/);
});

test("scrubber: block units are split without relying on newlines", () => {
  const html = "<p>Research process phases</p><p>Perspectives on stellar navigation</p><p>Ethics and privacy</p>";
  const result = { learning_plan: [{ content_area: html }] };
  scrubInstructionBleed(result, GAD, COURSE_TEXT, "test", extractRequestedConcepts(GAD));
  const scrubbed = result.learning_plan[0].content_area;
  assert.match(scrubbed, /Research process phases/);
  assert.match(scrubbed, /Ethics and privacy/);
  assert.doesNotMatch(scrubbed, /stellar/);
  assert.doesNotMatch(scrubbed, /<p>\s*<\/p>/);
});

test("scrubber: an all-bleed unit still empties the cell", () => {
  const result = { learning_plan: [{ time_frame: "Week 1", content_area: "<p>Perspectives on stellar navigation</p>" }] };
  scrubInstructionBleed(result, GAD, COURSE_TEXT, "test", extractRequestedConcepts(GAD));
  assert.equal(result.learning_plan[0].content_area, "");
});

test("scrubber: empty list wrappers are removed with the dropped bullet", () => {
  const html = "<p>Research process phases</p><ul><li>Perspectives on stellar navigation</li></ul>";
  const result = { learning_plan: [{ content_area: html }] };
  scrubInstructionBleed(result, GAD, COURSE_TEXT, "test", extractRequestedConcepts(GAD));
  assert.equal(result.learning_plan[0].content_area, "<p>Research process phases</p>");
});

test("scrubber: generic syllabus words do not blank legitimate content", () => {
  const instruction = "Create the learning plan for this course. Add measurable outcomes for inclusive research practices.";
  const html = "<p><strong>Concept Paper</strong></p><ul><li>Consultation records and learning log review</li><li>Ethics, privacy, intellectual property and inclusive practice</li></ul>";
  assert.equal(isFreeOfInstructionBleed("Consultation records and learning log review", instruction, COURSE_TEXT), true);
  assert.equal(isFreeOfInstructionBleed("Ethics, privacy, intellectual property and inclusive practice", instruction, COURSE_TEXT), true);
  const result = { learning_plan: [{ content_area: html }] };
  scrubInstructionBleed(result, instruction, COURSE_TEXT, "test", extractRequestedConcepts(instruction));
  assert.match(result.learning_plan[0].content_area, /learning log review/);
  assert.match(result.learning_plan[0].content_area, /inclusive practice/);
});

// ---------------------------------------------------------------------------
// Generation prompts — P0-1
// ---------------------------------------------------------------------------

function promptArgs(needs = 18) {
  return {
    planningContext: { yearLevel: 1, weeks: needs, semester: "1st Semester", programs: [{ name: "BS Computer Science" }] },
    courseTitle: "Introduction to Computing", courseDescription: COURSE_TEXT, courseCode: "IT 101",
    currentContents: {}, instruction: GAD, structure: { loops: [], variables: [] },
  };
}

test("prompts: authorized themes are admitted while the off-course DROP rule stays intact", () => {
  const withConcepts = getSyllabusPrompt({ ...promptArgs(), requestedConcepts: extractRequestedConcepts(GAD) });
  assert.match(withConcepts, /AUTHORIZED CROSS-CUTTING THEMES/);
  assert.match(withConcepts, /Gender and Development/);
  assert.match(withConcepts, /ONE exception to the DROP rule/i);
  assert.match(withConcepts, /DROP that item and apply the rest/);
  assert.match(withConcepts, /learning_content.*learning_outcome|learning_outcome.*learning_content/s);
  const withoutConcepts = getSyllabusPrompt(promptArgs());
  assert.doesNotMatch(withoutConcepts, /AUTHORIZED CROSS-CUTTING THEMES/);
  assert.match(withoutConcepts, /Topics outside the course description must never appear/);
  const revision = getRevisionPrompt({ ...promptArgs(), requestedConcepts: extractRequestedConcepts(RAI) });
  assert.match(revision, /AUTHORIZED CROSS-CUTTING THEMES/);
  assert.match(revision, /responsible ai use/i);

  const scopedInstruction = "For Week 1 only, explicitly include GAD policy (Gender and Development) and Responsible Use of AI as topics.";
  const scoped = getSyllabusPrompt({ ...promptArgs(), instruction: scopedInstruction,
    requestedConcepts: extractRequestedConcepts(scopedInstruction) });
  assert.match(scoped, /AUTHORIZED CROSS-CUTTING THEMES FOR Week 1 ONLY/);
  assert.match(scoped, /do NOT add them to any other week/i);
  assert.match(scoped, /a later week may keep theme wording that already existed/);
  assert.match(scoped, /must not gain the new theme wording from this request/);
  assert.doesNotMatch(scoped, /cell of each affected week/);
  const inclusiveInstruction = "For Week 1, explicitly include GAD policy (Gender and Development) and Responsible Use of AI as topics.";
  const inclusive = getSyllabusPrompt({ ...promptArgs(), instruction: inclusiveInstruction,
    requestedConcepts: extractRequestedConcepts(inclusiveInstruction) });
  assert.match(inclusive, /NAMED-WEEK TARGET/);
  assert.match(inclusive, /Later weeks may also integrate it/);
  assert.doesNotMatch(inclusive, /AUTHORIZED CROSS-CUTTING THEMES FOR Week 1 ONLY/);
  assert.doesNotMatch(inclusive, /do NOT add them to any other week/i);
  const broad = getSyllabusPrompt({ ...promptArgs(), instruction: "Integrate GAD policy across the course.",
    requestedConcepts: extractRequestedConcepts("Integrate GAD policy across the course.") });
  assert.match(broad, /NAMED-WEEK TARGET/);
  assert.doesNotMatch(broad, /AUTHORIZED CROSS-CUTTING THEMES FOR Week 1 ONLY/);
  const scopedRevision = getRevisionPrompt({ ...promptArgs(), instruction: scopedInstruction,
    requestedConcepts: extractRequestedConcepts(scopedInstruction) });
  assert.match(scopedRevision, /AUTHORIZED CROSS-CUTTING THEMES FOR Week 1 ONLY/);
  const inclusiveRevision = getRevisionPrompt({ ...promptArgs(), instruction: inclusiveInstruction,
    requestedConcepts: extractRequestedConcepts(inclusiveInstruction) });
  assert.doesNotMatch(inclusiveRevision, /AUTHORIZED CROSS-CUTTING THEMES FOR Week 1 ONLY/);
});

test("week exclusivity is detected only from explicit instruction wording", () => {
  assert.equal(hasExplicitWeekExclusivity("For Week 1, explicitly include GAD and Responsible Use of AI."), false);
  assert.equal(hasExplicitWeekExclusivity("For Week 1 only, explicitly include GAD and Responsible Use of AI."), true);
  assert.equal(hasExplicitWeekExclusivity("Add GAD and Responsible Use of AI to Week 1 only. Do not change any other week."), true);
  assert.equal(hasExplicitWeekExclusivity("Integrate GAD across the course."), false);
  assert.equal(hasExplicitWeekExclusivity("Use only academic sources for Week 1."), false);
});

// ---------------------------------------------------------------------------
// Operation planner / value — P0-3, P0-4
// ---------------------------------------------------------------------------

test("invalidPlanPrompt is honest (no false 'combined request' claim)", () => {
  const message = invalidPlanPrompt(["learning_plan"]);
  assert.match(message, /learning_plan/);
  assert.match(message, /Try one section at a time/);
  assert.doesNotMatch(message, /combined request/i);
});

test("planner prompt carries the theme-shape rule and the narrowed SDG rule", async () => {
  const definition = { name: "learning_plan", label: "Learning Plan", binding: "learning_plan",
    semantic: { id: "plan", role: "learning_plan", confirmed: true },
    fields: [
      { name: "content_area", label: "Content Area", binding: "learning_content", semantic: { id: "topic", role: "learning_content", confirmed: true } },
      { name: "outcomes", label: "Topic Outcomes", binding: "learning_outcome", semantic: { id: "outcome", role: "learning_outcome", confirmed: true } },
    ] };
  let plannerRules = [];
  await resolveOperationScopes({ instruction: GAD, keys: ["learning_plan"],
    currentContents: { learning_plan: [{ content_area: "<p>Orientation</p>", outcomes: "<p>Describe the course.</p>" }] },
    structure: { variables: [], loops: [definition] }, requestedConcepts: extractRequestedConcepts(GAD),
    callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        plannerRules = JSON.parse(args.syllabusPrompt).rules;
        return { outcome: "ambiguous", message: "stop" };
      }
      return { approved: true, reason: "valid", message: null };
    },
  }).catch(() => {});
  const themeRule = plannerRules.find(rule => /CROSS-CUTTING THEME REQUEST/.test(rule));
  assert.ok(themeRule && /learning_content/.test(themeRule) && /learning_outcome/.test(themeRule));
  assert.ok(themeRule.includes("Do NOT add or change teaching activities or assessment tasks unless"));
  assert.ok(themeRule.includes("concise theme wording"));
  assert.ok(plannerRules.some(rule => /SDG-only topic request is ONLY one that explicitly asks/.test(rule)));
  assert.ok(plannerRules.some(rule => /never append a second line/i.test(rule)));
  assert.ok(plannerRules.some(rule => rule.includes("target the LAST existing list_item") && rule.includes("findText null")));
});

// Live Dec-2026 probe: "Add CHED/COPE/DOAJ references" scoped to Suggested
// Additional References was refused because the named issuers were read as
// cross-cutting themes requiring Learning Plan edits. The theme contract only
// applies when the plan is in the selected scope.
test("planner: named issuers are not theme work when the selection excludes the plan", async () => {
  const structure = { variables: [{ name: "suggested_additional_references", valueSource: "user", resourceContent: "references",
    semantic: { id: "refs", role: "references", confirmed: true } }],
    loops: [{ name: "learning_plan", valueSource: "user", semantic: { id: "plan", role: "learning_plan", confirmed: true }, fields: [
      { name: "content_area", valueSource: "user", semantic: { role: "learning_content", confirmed: true } },
      { name: "outcomes", valueSource: "user", semantic: { role: "learning_outcome", confirmed: true } },
    ] }] };
  const instruction = "Add Professional Organizations and Standards references from CHED, COPE, DOAJ and ERIC to Suggested Additional References.";
  const concepts = extractRequestedConcepts(instruction);
  assert.deepEqual(concepts, ["CHED", "COPE", "DOAJ", "ERIC"]);
  const rulesFor = async keys => {
    let rules = [];
    await resolveOperationScopes({ instruction, keys,
      currentContents: { suggested_additional_references: "", learning_plan: [{ content_area: "<p>Orientation</p>", outcomes: "<p>Describe the course.</p>" }] }, structure,
      requestedConcepts: concepts,
      callModel: async args => {
        if (args.systemPrompt.startsWith("Resolve an instructor")) {
          rules = JSON.parse(args.syllabusPrompt).rules;
          return { outcome: "ambiguous", message: "stop" };
        }
        return { approved: true, reason: "valid", message: null };
      },
    }).catch(() => {});
    return rules;
  };
  const referencesOnly = await rulesFor(["suggested_additional_references"]);
  assert.equal(referencesOnly.some(rule => /CROSS-CUTTING THEME REQUEST/.test(rule)), false,
    "a references-only selection must not demand Learning Plan topic/outcome edits");
  const planInScope = await rulesFor(["suggested_additional_references", "learning_plan"]);
  assert.ok(planInScope.some(rule => /CROSS-CUTTING THEME REQUEST/.test(rule)),
    "an in-scope plan keeps the existing theme contract");
});

const topicField = { name: "content_area", label: "Content Area", valueSource: "user", binding: "learning_content",
  semantic: { id: "topic-field-id", role: "learning_content", confirmed: true } };
const weekField = { name: "time_frame", label: "Time Frame", valueSource: "user", binding: "week_range",
  semantic: { id: "week-field-id", role: "week_range", confirmed: true } };
const planLoop = { name: "learning_plan", label: "Learning Plan", valueSource: "user",
  semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, topicSdgFieldId: "topic-field-id",
  fields: [weekField, topicField] };

test("value stage: a prose RAI edit is not an SDG target and a stray sdgIds payload is stripped", async () => {
  const currentContents = { learning_plan: [{ _rowId: "11111111-1111-4111-a111-111111111111", _sdgIds: "[]", time_frame: "<p>Week 1</p>", content_area: "<p>Course Orientation</p>" }] };
  let sawSdgFlag = null;
  const callModel = async args => {
    if (args.systemPrompt.startsWith("Resolve an instructor")) {
      const input = JSON.parse(args.syllabusPrompt);
      const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "Content Area");
      return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [{
        kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end",
        findText: null, mark: null, listType: null, count: 1,
        instruction: "Add responsible AI use to the topic text; keep other cells unchanged.",
      }] };
    }
    if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
    const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
    sawSdgFlag = input.tasks[0].isTopicSdgTarget;
    return { values: [{ operationId: input.tasks[0].operation.id,
      value: { text: "Course Orientation with responsible AI use", sdgIds: ["SDG4"] } }] };
  };
  const result = await runOperationUpdate({ instruction: RAI, keys: ["learning_plan"], currentContents,
    structure: { variables: [], loops: [planLoop] }, course: {}, planningContext: {}, callModel, requestedConcepts: extractRequestedConcepts(RAI) });
  assert.equal(sawSdgFlag, false, "a prose edit must not be presented as an SDG target");
  assert.equal(result.groups[0].changes.values[0].value.text, "Course Orientation with responsible AI use");
  assert.equal(result.groups[0].changes.values[0].value.sdgIds, undefined,
    "a stray sdgIds payload on a prose edit is stripped before the guard sees it");
});

test("variance: an SDG-flavored plan for a GAD prose request cannot reach ALREADY_SATISFIED", async () => {
  const currentContents = { learning_plan: [{ _rowId: "11111111-1111-4111-a111-111111111111", _sdgIds: "[]", time_frame: "<p>Week 1</p>", content_area: "<p>Course Orientation</p>" }] };
  const callModel = async args => {
    if (args.systemPrompt.startsWith("Resolve an instructor")) {
      const input = JSON.parse(args.syllabusPrompt);
      const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "Content Area");
      return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [{
        kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end",
        findText: null, mark: null, listType: null, count: 1,
        instruction: "Keep the existing topic text byte-for-byte and change only sdgIds to SDG4.",
      }] };
    }
    if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
    const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
    return { values: [{ operationId: input.tasks[0].operation.id,
      value: { text: "Course Orientation with GAD perspectives", sdgIds: ["SDG4"] } }] };
  };
  const result = await runOperationUpdate({ instruction: GAD, keys: ["learning_plan"], currentContents,
    structure: { variables: [], loops: [planLoop] }, course: {}, planningContext: {}, callModel });
  assert.equal(result.groups[0].changes.values[0].value.sdgIds, undefined);
  assert.match(result.groups[0].changes.values[0].value.text, /GAD perspectives/);
});

// ---------------------------------------------------------------------------
// LP -> outline reprojection — P1
// ---------------------------------------------------------------------------

const outlineLoop = { name: "course_outline", label: "Course Outline", valueSource: "user",
  semantic: { id: "outline-id", role: "course_outline", confirmed: true },
  fields: [
    { name: "week_range", label: "Week", valueSource: "user", binding: "week_range", semantic: { id: "ow", role: "week_range", confirmed: true } },
    { name: "learning_content", label: "Learning Content", valueSource: "user", binding: "learning_content", semantic: { id: "ot", role: "learning_content", confirmed: true } },
  ] };
const reprojectionStructure = { variables: [], loops: [outlineLoop, planLoop] };
const baseline = {
  learning_plan: [
    { time_frame: "<p>Week 1</p>", content_area: "<p>Orientation</p>" },
    { time_frame: "<p>Week 2</p>", content_area: "<p>Computer systems</p>" },
  ],
  course_outline: [
    { week_range: "<p>Week 1</p>", learning_content: "<p>Orientation</p>" },
    { week_range: "<p>Week 2</p>", learning_content: "<p>Computer systems</p>" },
  ],
};

test("reprojection: a week-targeted LP edit updates only the matching outline week", () => {
  const candidate = structuredClone(baseline);
  candidate.learning_plan[1].content_area = "<p>Computer systems with responsible AI use</p>";
  const result = reprojectOutlineWeeks({ baselineContents: baseline, candidateContents: candidate, structure: reprojectionStructure });
  assert.ok(result);
  assert.deepEqual(result.rowIndices, [1]);
  assert.deepEqual(result.changes, { 1: { learning_content: "<p>Computer systems with responsible AI use</p>" } });
  assert.deepEqual(result.sourceWeeks, ["Week 2"]);
  assert.equal(baseline.course_outline[0].learning_content, "<p>Orientation</p>", "unrelated outline row is untouched");
});

test("reprojection: the plan's SDG footer is not copied into the outline topic", () => {
  const candidate = structuredClone(baseline);
  candidate.learning_plan[0].content_area = "<p>Orientation and responsible AI use</p><p data-sdg-focus=\"true\"><strong>SDG Focus:</strong><br>(5) Gender Equality</p>";
  const result = reprojectOutlineWeeks({ baselineContents: baseline, candidateContents: candidate, structure: reprojectionStructure });
  assert.ok(result);
  const topic = result.changes[0].learning_content;
  assert.match(topic, /Orientation and responsible AI use/);
  assert.doesNotMatch(topic, /data-sdg-focus/);
  assert.doesNotMatch(topic, /SDG Focus/);
});

test("reprojection: no outline, no teaching change, or an excluded outline is a no-op", () => {
  const candidate = structuredClone(baseline);
  candidate.learning_plan[0].content_area = "<p>Orientation and GAD perspectives</p>";
  assert.equal(reprojectOutlineWeeks({ baselineContents: baseline, candidateContents: candidate, structure: { variables: [], loops: [planLoop] } }), null);
  assert.equal(reprojectOutlineWeeks({ baselineContents: baseline, candidateContents: candidate,
    structure: reprojectionStructure, excludedKeys: ["course_outline"] }), null);
  const resourcesOnly = structuredClone(baseline);
  resourcesOnly.learning_plan[0].resources_materials = "New slides";
  assert.equal(reprojectOutlineWeeks({ baselineContents: baseline, candidateContents: resourcesOnly, structure: reprojectionStructure }), null);
});
