const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../src");
const {
  describePlanRows, computeAnchors, buildAnchorHint, termMilestoneInfo, planMilestoneWeeks,
} = require(path.join(SRC, "modules/ai/generation/annotation-anchors"));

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
  ];
}

test("term structure matches the prompt formulas (19 weeks)", () => {
  assert.deepEqual(termMilestoneInfo(19), { examWeeks: [9, 18], careWeeks: [10, 19] });
  for (let weeks = 4; weeks <= 30; weeks += 1) {
    assert.deepEqual(termMilestoneInfo(weeks).examWeeks, planMilestoneWeeks(weeks), `weeks=${weeks} must reuse the prompts helper`);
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
});


test("anchors are five per dimension, staggered, within eligible rows", () => {
  const described = describePlanRows({
    contents: { learning_plan: rowsFixture() },
    loops: [LOOP],
    milestones: termMilestoneInfo(19).examWeeks,
  });
  const anchors = computeAnchors(described);
  const eligibleIdx = new Set(described.filter(r => r.eligible).map(r => r.rowIndex));
  assert.equal(anchors.gad.length, 5);
  assert.equal(anchors.ai.length, 5);
  assert.ok(anchors.gad.every(i => eligibleIdx.has(i)));
  assert.ok(anchors.ai.every(i => eligibleIdx.has(i)));
  assert.notDeepEqual(anchors.gad, anchors.ai);
  const overlap = anchors.gad.filter(i => anchors.ai.includes(i));
  assert.ok(overlap.length < 5, "lists must not all collide");
});


test("anchor hint names the week, the DLO duty and the topic duty", () => {
  const described = describePlanRows({
    contents: { learning_plan: rowsFixture() },
    loops: [LOOP],
    milestones: termMilestoneInfo(19).examWeeks,
  });
  const hint = buildAnchorHint(described, computeAnchors(described));
  assert.match(hint, /this row should carry a gender-responsive DLO; its Content Area topic should mention/);
  assert.match(hint, /this row should carry an AI-assisted DLO; its Content Area topic should mention/);
  assert.match(hint, /Week 1/);
});
