const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../src");
const {
  describePlanRows, describeTermWeeks, computeAnchors, buildAnchorHint, termMilestoneInfo, hasAiEvidence, resolveAiGrounded,
} = require(path.join(SRC, "modules/ai/generation/annotation-anchors"));
const { getSyllabusPrompt } = require(path.join(SRC, "modules/ai/llm/prompts"));

const LOOP = {
  name: "learning_plan",
  semantic: { role: "learning_plan", confirmed: true },
  fields: [
    { name: "time_frame", semantic: { role: "week_range", confirmed: true } },
    { name: "content_area", semantic: { role: "learning_content", confirmed: true } },
    { name: "desired_learning_outcomes", semantic: { role: "learning_outcome", confirmed: true } },
    { name: "references", semantic: { role: "references", confirmed: true } },
  ],
};
function rowsFixture() {
  const row = (week, topic, outcome) => ({ time_frame: week, content_area: topic, desired_learning_outcomes: outcome, references: "" });
  return [
    row("Week 1", "Introduction to Gender and Development (GAD) in computing", "Describe ethical, gender-responsive and inclusive professional practice."),
    row("Weeks 2-3", "Computing history and discipline matrix", "Explain the phases of a software workflow."),
    row("Weeks 4-5", "Documentation using AI-assisted research tools", "Apply AI-assisted documentation with responsible use of Artificial Intelligence."),
    row("Weeks 6-7", "Requirements analysis", "Analyze a workplace scenario into functional requirements."),
    row("Week 8", "User needs analysis", "Evaluate inclusive and gender-responsive design choices."),
    row("Week 9", "Midterm integration", "Integrate lessons with a gender-responsive lens."),
    row("Week 10", "CARE Week", "N/A"),
    row("Weeks 11-12", "Design patterns", "Design a component diagram for a sample system."),
    row("Weeks 13-14", "Testing strategies", "Create a test plan for a sample project."),
    row("Week 15", "Deployment pipelines", "Deploy a sample application to a staging server."),
    row("Week 16", "Maintenance ethics", "Assess maintenance trade-offs for a legacy system."),
    row("Week 17", "Professional portfolio", "Present a portfolio of coursework artifacts."),
    row("Week 18", "Final integration", "Integrate all lessons in a capstone review."),
    row("Week 19", "CARE Week", "N/A"),
    row("", "", ""),
    row("Week 20", "", ""),
  ];
}

test("term structure matches the real prompt week values (19 weeks)", () => {
  assert.deepEqual(termMilestoneInfo(19), { examWeeks: [9, 18], careWeeks: [10, 19] });
  // Compare against the numbers the syllabus prompt actually emits, not a
  // second copy of the formula in this module.
  const structure = {
    variables: [],
    loops: [{
      ...LOOP,
      fields: [...LOOP.fields, { name: "row_type", semantic: { role: "care_week_flag", confirmed: true } }],
    }],
  };
  const promptWeek = (prompt, pattern, label) => {
    const match = prompt.match(pattern);
    assert.ok(match, `prompt must name the ${label} week`);
    return Number(match[1]);
  };
  for (const weeks of [4, 18, 19, 20, 30]) {
    const prompt = getSyllabusPrompt({
      planningContext: { weeks, yearLevel: 1, programs: [{ name: "BS Information Technology" }], courseSdgIds: [] },
      courseTitle: "Introduction to Computing",
      courseDescription: "An introduction to computing.",
      courseCode: "IT 101",
      currentContents: {},
      instruction: "",
      contextSections: {},
      structure,
      lockedFields: {},
    });
    const info = termMilestoneInfo(weeks);
    assert.equal(info.careWeeks[0], promptWeek(prompt, /CARE WEEKS: Week (\d+) and Week \d+ are institutional CARE Weeks/, "mid-term CARE"), `weeks=${weeks} CARE`);
    assert.equal(info.examWeeks[0], promptWeek(prompt, /"Week (\d+)" \(midterm examination\)/, "midterm examination"), `weeks=${weeks} midterm exam`);
    assert.equal(info.examWeeks[1], promptWeek(prompt, /"Week (\d+)" \(final examination or defense\)/, "final examination"), `weeks=${weeks} final exam`);
  }
});


test("describePlanRows excludes CARE, exam-milestone and empty rows", () => {
  const described = describePlanRows({
    contents: { learning_plan: rowsFixture() },
    loops: [LOOP],
    milestones: termMilestoneInfo(19).examWeeks,
  });
  const byWeek = new Map(described.map(r => [r.week, r]));
  assert.equal(byWeek.get("Week 10").eligible, false);
  assert.equal(byWeek.get("Week 10").care, true);
  assert.equal(byWeek.get("Week 9").eligible, false);
  assert.equal(byWeek.get("Week 9").milestone, true);
  assert.equal(byWeek.get("Week 1").eligible, true);
  assert.equal(byWeek.get("").eligible, false, "an all-blank shell row is ineligible");
  assert.equal(byWeek.get("Week 20").eligible, true, "a week-only shell row is eligible: the week cell alone makes it non-empty");
});


test("a fresh plan (single blank shell row) still produces an anchor hint from term weeks", () => {
  // Seed shape from content-initializer: one row, every editable field "".
  const fresh = [{ time_frame: "", content_area: "", desired_learning_outcomes: "", references: "" }];
  const described = describePlanRows({
    contents: { learning_plan: fresh },
    loops: [LOOP],
    milestones: termMilestoneInfo(19).examWeeks,
  });
  assert.equal(described.length, 1);
  assert.equal(described.some(r => r.eligible), false, "the blank shell row anchors nothing");
  assert.equal(buildAnchorHint(described, computeAnchors(described)), "");
  // Caller fallback (generate-chunked): no eligible rows -> term weeks.
  const synthetic = describeTermWeeks(19);
  const hint = buildAnchorHint(synthetic, computeAnchors(synthetic, { aiGrounded: true }));
  assert.ok(hint.length > 0, "fresh drafts still get anchor suggestions");
  assert.match(hint, /Week 1/);
  assert.match(hint, /gender-responsive/);
  assert.match(hint, /AI-assisted/);
  assert.doesNotMatch(hint, /^- Week (?:9|10|18|19):/m, "CARE and exam weeks are never suggested");
});


test("anchors are five per dimension, staggered, within eligible rows", () => {
  const described = describePlanRows({
    contents: { learning_plan: rowsFixture() },
    loops: [LOOP],
    milestones: termMilestoneInfo(19).examWeeks,
  });
  const anchors = computeAnchors(described, { aiGrounded: true });
  const eligibleIdx = new Set(described.filter(r => r.eligible).map(r => r.rowIndex));
  assert.equal(anchors.gad.length, 5);
  assert.equal(anchors.ai.length, 5);
  assert.deepEqual(computeAnchors(described).ai, [], "fail-closed: a caller that forgets the flag gets no AI anchors");
  assert.ok(anchors.gad.every(i => eligibleIdx.has(i)));
  assert.ok(anchors.ai.every(i => eligibleIdx.has(i)));
  assert.notDeepEqual(anchors.gad, anchors.ai);
  const overlap = anchors.gad.filter(i => anchors.ai.includes(i));
  assert.ok(overlap.length < 5, "lists must not all collide");
});


test("anchor hint names the week and suggests a DLO, without instructing topic injection", () => {
  const described = describePlanRows({
    contents: { learning_plan: rowsFixture() },
    loops: [LOOP],
    milestones: termMilestoneInfo(19).examWeeks,
  });
  const hint = buildAnchorHint(described, computeAnchors(described, { aiGrounded: true }));
  assert.match(hint, /this row is a good place for a gender-responsive DLO only if its topic supports it/);
  assert.match(hint, /this row is a good place for an AI-assisted DLO only if its topic supports it/);
  assert.match(hint, /Week 1/);
  // The one promoted rule, and never an instruction to mention a dimension in a topic.
  assert.match(hint, /a row should mention a dimension only when its topic supports it/);
  assert.match(hint, /never add a dimension to a topic to justify an outcome/);
  assert.match(hint, /other rows may also mention a dimension when the lesson genuinely supports it/);
  assert.doesNotMatch(hint, /only on its listed rows|Content Area topic should mention|in both the topic and the DLO|do not mention gender-responsive\/GAD or AI-assisted\/artificial intelligence in the topic/);
});


test("AI anchors are gated on course evidence; GAD anchors are not", () => {
  assert.equal(hasAiEvidence("Introduction to Computing: history, hardware, and software workflows."), false);
  assert.equal(hasAiEvidence("Apply AI-assisted tools in requirements gathering."), true);
  assert.equal(hasAiEvidence("Responsible use of artificial intelligence in deployment."), true);

  const described = describePlanRows({
    contents: { learning_plan: rowsFixture() },
    loops: [LOOP],
    milestones: termMilestoneInfo(19).examWeeks,
  });
  const grounded = computeAnchors(described, { aiGrounded: true });
  const ungrounded = computeAnchors(described, { aiGrounded: false });
  assert.equal(grounded.ai.length, 5);
  assert.deepEqual(ungrounded.ai, [], "no AI evidence anywhere -> no AI anchors, not filler");
  assert.deepEqual(ungrounded.gad, grounded.gad, "GAD anchors are unaffected by the AI gate");
  const hint = buildAnchorHint(described, ungrounded);
  assert.doesNotMatch(hint, /AI-assisted DLO/);
  assert.match(hint, /gender-responsive DLO/);
});


test("resolveAiGrounded resolves course outcomes by semantic role, not literal key", () => {
  const entries = [
    { name: "objectives", semantic: { role: "course_outcomes", confirmed: true } },
    { name: "plan", semantic: { role: "learning_plan", confirmed: true } },
    { name: "draft_outcomes", semantic: { role: "course_outcomes", confirmed: false } },
  ];
  const tierContext = { objectives: [{ outcome: "Explain software workflows in organizations." }] };
  assert.equal(resolveAiGrounded({ description: "Computing fundamentals.", entries, tierContext, currentContents: {} }), false);
  assert.equal(resolveAiGrounded({
    description: "Computing fundamentals.", entries,
    tierContext: { objectives: [{ outcome: "Apply AI-assisted tools to a requirements task." }] },
    currentContents: {},
  }), true, "AI in a generated outcome grounds the gate");
  assert.equal(resolveAiGrounded({
    description: "Computing fundamentals.", entries, tierContext: {},
    currentContents: { objectives: [{ outcome: "Use artificial intelligence responsibly." }] },
  }), true, "AI in a saved outcome grounds the gate");
  assert.equal(resolveAiGrounded({
    description: "Computing fundamentals.", entries, tierContext: {},
    currentContents: { draft_outcomes: [{ outcome: "Discuss generative AI." }] },
  }), false, "unconfirmed role entries are not evidence");
  assert.equal(resolveAiGrounded({ description: "An AI-aware computing course.", entries: [], tierContext: {}, currentContents: {} }), true,
    "the description alone can ground the gate");
});
