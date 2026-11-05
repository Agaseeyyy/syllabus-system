"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildScheduledBlocks, validateOutlineSchedule, projectScheduledOutline } = require("../src/modules/ai/generation/scheduled-blocks");
const { classifyKeysToChunks } = require("../src/modules/ai/generation/chunk-planner");

const loop = (name, role) => ({ name, semantic: { role, confirmed: true }, fields: [
  { name: "when", semantic: { role: "week_range", confirmed: true } },
  { name: "content", semantic: { role: "learning_content", confirmed: true } },
  { name: "readings", semantic: { role: "references", confirmed: true } },
] });
const structure = { loops: [loop("plan", "learning_plan"), loop("outline", "course_outline")] };

test("outline drafting follows the authoritative learning plan instead of sharing an independent write call", () => {
  assert.deepEqual(classifyKeysToChunks(["outline", "plan"], structure), [
    { name: "learning_plan", keys: ["plan"] }, { name: "course_outline", keys: ["outline"] },
  ]);
});

test("generated course scope and requirements precede the scheduled plan and its source assignments", () => {
  const variables = [
    { name: "scope", semantic: { role: "course_description", confirmed: true } },
    { name: "deliverables", semantic: { role: "course_requirements", confirmed: true } },
  ];
  assert.deepEqual(classifyKeysToChunks(["plan", "scope", "deliverables"], { ...structure, variables }), [
    { name: "metadata", keys: ["scope"] }, { name: "outcomes", keys: ["deliverables"] }, { name: "learning_plan", keys: ["plan"] },
  ]);
});

test("scheduled blocks retain identities, mixed orientation content and deliverables but exclude citation text", () => {
  const contents = { plan: [
    { when: "Weeks 1-2 (10 hours)", content: "<p>Orientation</p><ul><li>Computing history</li></ul>", assessment: "Recorded portfolio presentation", readings: "Stale bibliography" },
    { when: "Week 3", content: "CARE Week", readings: "N/A" },
  ] };
  const first = buildScheduledBlocks(contents, structure);
  const second = buildScheduledBlocks(contents, structure);
  assert.equal(first[0].blocks[0].rowId, second[0].blocks[0].rowId);
  assert.equal(first[0].blocks[0].classification, "instructional");
  assert.equal(first[0].blocks[0].content.assessment, "Recorded portfolio presentation");
  assert.equal(first[0].blocks[0].content.readings, undefined);
  assert.equal(first[0].blocks[1].care, true);
});

test("a 19-row outline can project ten multiweek plan blocks without row-for-row agreement", () => {
  const spans = [[1, 2], [3, 4], [5, 6], [7, 8], [9, 9], [10, 10], [11, 13], [14, 15], [16, 18], [19, 19]];
  const contents = {
    plan: spans.map(([start, end]) => ({ when: `Weeks ${start}-${end}`, content: [10, 19].includes(start) ? "CARE Week" : "Computing instruction" })),
    outline: Array.from({ length: 19 }, (_, index) => ({ when: `Week ${index + 1}`, content: [10, 19].includes(index + 1) ? "CARE Week" : "Computing summary" })),
  };
  const blocks = buildScheduledBlocks(contents, structure);
  assert.equal(blocks[0].blocks.length, 10);
  assert.doesNotThrow(() => validateOutlineSchedule(contents, structure, blocks));
  contents.outline[9].content = "Programming";
  assert.throws(() => validateOutlineSchedule(contents, structure, blocks), /Week 10/);
});

test("a 12-row research outline may split a combined final presentation block", () => {
  const spans = [[1, 1], [2, 3], [4, 5], [6, 8], [9, 9], [10, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 19]];
  const contents = { plan: spans.map(([start, end]) => ({ when: `Weeks ${start}-${end}`, content: [10, 19].includes(start) ? "CARE Week" : "Research methods" })) };
  contents.outline = contents.plan.flatMap(row => row.when === "Weeks 17-18" ? [{ ...row, when: "Week 17" }, { ...row, when: "Week 18" }] : [{ ...row }]);
  assert.equal(contents.outline.length, 12);
  assert.doesNotThrow(() => validateOutlineSchedule(contents, structure, buildScheduledBlocks(contents, structure)));
  contents.outline.pop();
  assert.throws(() => validateOutlineSchedule(contents, structure, buildScheduledBlocks(contents, structure)), /omits weeks/);
});

test("conflicting or unreadable schedules fail without changing saved inputs", () => {
  const plan = [{ when: "Weeks 1-4", content: "Chapter 4" }, { when: "Weeks 4-6", content: "Chapter 5" }];
  const before = structuredClone(plan);
  assert.throws(() => buildScheduledBlocks({ plan }, structure), /overlapping week/);
  assert.deepEqual(plan.map(row => ({ when: row.when, content: row.content })), before);
  assert.throws(() => buildScheduledBlocks({ plan: [{ when: "Weeks 1-0", content: "CPU" }] }, structure), /week/);
});

test("a simple outline is projected from exact block topics and splits only to meet its row floor", () => {
  const contents = { plan: [{ when: "Weeks 1-2", content: "<p>HTML and CSS</p>", readings: "" }, { when: "Week 3", content: "CARE Week" }] };
  const blocks = buildScheduledBlocks(contents, structure);
  const outline = { ...loop("outline", "course_outline"), fields: loop("outline", "course_outline").fields.slice(0, 2), minRows: 3 };
  const result = projectScheduledOutline(outline, blocks, [{ _rowId: "existing-care", when: "Week 3" }]);
  assert.deepEqual(result.map(row => row.when), ["Week 1", "Week 2", "Week 3"]);
  assert.deepEqual(result.map(row => row.content), ["<p>HTML and CSS</p>", "<p>HTML and CSS</p>", "CARE Week"]);
  assert.equal(result[2]._rowId, "existing-care");
  assert.equal(new Set(result.map(row => row._rowId)).size, 3);
  assert.equal(projectScheduledOutline(outline, blocks, [], [{ when: "Week 1" }]), null, "locked rows are not projected");
  assert.equal(projectScheduledOutline({ ...outline, fields: outline.fields.map(field => ({ ...field, locked: true })) }, blocks), null);
});

test("existing CARE-only week labels retain their single scheduled week", () => {
  const contents = { plan: [{ when: "Weeks 1-2", content: "CPU" }, { when: "CARE Week", content: "CARE Week" }],
    outline: [{ when: "Week 1", content: "CPU" }, { when: "Week 2", content: "CPU" }, { when: "CARE Week", content: "CARE Week" }] };
  const blocks = buildScheduledBlocks(contents, structure);
  assert.equal(blocks[0].blocks[1].startWeek, 3);
  assert.doesNotThrow(() => validateOutlineSchedule(contents, structure, blocks));
});

test("generic outline columns are an explicit mapping blocker, never a silent validation success", () => {
  const contents = { plan: [{ when: "Week 1", content: "Computing" }], outline: [{ when: "Week 7", content: "Unrelated topic" }] };
  const generic = { ...structure, loops: [structure.loops[0], { ...structure.loops[1], fields: structure.loops[1].fields.map(field => ({
    ...field, semantic: { ...field.semantic, role: "generic" },
  })) }] };
  assert.throws(() => validateOutlineSchedule(contents, generic, buildScheduledBlocks(contents, generic)), /Generic columns cannot validate/);
});

test("reconciled sample teaching blocks preserve course-specific groupings and deliverables", () => {
  // These fixtures explicitly choose the sample learning-plan timing; they are
  // not claims that the source DOCX outline/assessment contradictions are valid.
  const samples = [
    { name: "BSCS", outlineRows: 19, blocks: [
      [1, 2, "Computing foundations and orientation", "Learning log"], [3, 4, "Computational thinking", "Pseudocode and flowchart"],
      [5, 6, "Systems, data representation and OS", "Systems lab"], [7, 8, "Networking and cybersecurity", "Network activity"],
      [9, 9, "Review of Weeks 1-8", "Midterm examination"], [10, 10, "CARE Week", "Consultation"],
      [11, 13, "Accessible HTML and CSS", "Web portfolio prototype"], [14, 15, "Applied computing domains and ethics", "Case analysis"],
      [16, 18, "Functional web e-portfolio", "Final portfolio defense"], [19, 19, "CARE Week", "Consultation"],
    ] },
    { name: "Capstone", outlineRows: 10, blocks: [
      [1, 1, "Project orientation and approved guidelines", "Project plan"], [2, 4, "Chapter 4 implementation", "80% prototype and logical model"],
      [5, 6, "Chapter 5 results", "100% prototype"], [7, 7, "Finalize Chapters 1-5", "Pre-Oral preparation"],
      [8, 9, "Pre-Oral Defense", "Oral examination"], [10, 10, "CARE Week", "N/A"],
      [11, 12, "Final prototype and documentation", "Final defense preparation"], [13, 15, "Final Oral Defense", "Final oral examination"],
      [16, 18, "ACM manuscript and bluebook", "Publication-ready submission"], [19, 19, "CARE Week", "N/A"],
    ] },
    { name: "Research", outlineRows: 12, blocks: [
      [1, 1, "Orientation, research ethics, gender responsiveness and responsible AI", "Ethics reflection"],
      [2, 3, "Research overview and scholarly databases", "Search log"], [4, 5, "Gaps, SMART objectives and questions", "Problem statement"],
      [6, 8, "Literature synthesis and research integrity", "Ten-article literature review"], [9, 9, "Midterm project completion", "Recorded midterm presentation"],
      [10, 10, "CARE Week", "N/A"], [11, 12, "Quantitative computing research", "Methodology draft"],
      [13, 14, "Qualitative research", "Qualitative analysis"], [15, 16, "Mixed methods", "Integrated design"],
      [17, 18, "Concept paper completion and presentation", "Recorded final presentation"], [19, 19, "CARE Week", "N/A"],
    ] },
  ];
  for (const sample of samples) {
    const plan = sample.blocks.map(([start, end, content, task]) => ({ when: start === end ? `Week ${start}` : `Weeks ${start}-${end}`, content, task }));
    const schedules = buildScheduledBlocks({ plan }, structure);
    assert.equal(schedules[0].blocks.length, sample.blocks.length, sample.name);
    assert.deepEqual(schedules[0].blocks.map(block => block.content.task), plan.map(row => row.task));
    const outline = { ...loop("outline", "course_outline"), fields: loop("outline", "course_outline").fields.slice(0, 2), minRows: sample.outlineRows };
    const projected = projectScheduledOutline(outline, schedules);
    assert.equal(projected.length, sample.outlineRows, sample.name);
    validateOutlineSchedule({ plan, outline: projected }, { loops: [structure.loops[0], outline] }, schedules);
  }
});
