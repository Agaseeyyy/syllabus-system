"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { buildScheduleFit, rewriteWeekCell, careTargetsFor } = require("../src/modules/ai/generation/schedule-fit");
const { validateProposal } = require("../src/modules/ai/generation/proposal-service");

const structure = {
  variables: [],
  loops: [
    {
      name: "learning_plan",
      label: "Learning Plan",
      semantic: { id: "plan-role", role: "learning_plan", confirmed: true },
      fields: [
        { name: "time_frame_contact_hours", semantic: { id: "week-field", role: "week_range", confirmed: true } },
        { name: "content_area", semantic: { id: "content-field", role: "learning_content", confirmed: true } },
      ],
    },
    {
      name: "course_outline",
      label: "Course Outline",
      semantic: { id: "outline-role", role: "course_outline", confirmed: true },
      fields: [
        { name: "week_range", semantic: { id: "outline-week", role: "generic", confirmed: true } },
        { name: "learning_content", semantic: { id: "outline-content", role: "learning_content", confirmed: true } },
      ],
    },
  ],
};

function rows() {
  return {
    learning_plan: [
      { _rowId: "p1", time_frame_contact_hours: "<p><span>Week 1</span></p>", content_area: "Orientation" },
      { _rowId: "p2", time_frame_contact_hours: "<p><span>Weeks 2 – 8</span></p>", content_area: "Foundations" },
      { _rowId: "p3", time_frame_contact_hours: "<p><span>Week 9</span></p>", content_area: "CARE WEEK" },
      { _rowId: "p4", time_frame_contact_hours: "<p><span>Weeks 10 – 17</span></p>", content_area: "Project" },
      { _rowId: "p5", time_frame_contact_hours: "<p><span>Week 18</span></p>", content_area: "<p><span>CARE WEEK</span></p>" },
    ],
    course_outline: [
      { week_range: "<p><span>Week 1</span></p>", learning_content: "Orientation" },
      { week_range: "<p><span>Weeks 2 – 8</span></p>", learning_content: "Foundations" },
      { week_range: "<p><span>Week 9</span></p>", learning_content: "CARE WEEK Consultation and reflection" },
      { week_range: "<p><span>Weeks 10 – 17</span></p>", learning_content: "Project" },
      { week_range: "<p><span>Week 18</span></p>", learning_content: "CARE WEEK Consultation and reflection" },
    ],
  };
}

test("fit extends the last topic and moves CARE to the term end", () => {
  const contents = rows();
  const snapshot = structuredClone(contents);
  const fit = buildScheduleFit({ currentContents: contents, structure, termWeeks: 19 });

  assert.equal(fit.unchanged, false);
  assert.deepEqual(fit.constraints, { termWeeks: 19, careWeeks: [9, 19] });
  assert.equal(fit.groups.length, 2);
  assert.equal(fit.groups[0].targetSection, "learning_plan");
  assert.equal(fit.groups[1].targetSection, "course_outline");
  assert.equal(fit.groups[0].changes[3].time_frame_contact_hours, "<p><span>Weeks 10 – 18</span></p>");
  assert.equal(fit.groups[0].changes[4].time_frame_contact_hours, "<p><span>Week 19</span></p>");
  assert.equal(fit.groups[1].changes[3].week_range, "<p><span>Weeks 10 – 17</span></p>".replace("10 – 17", "10 – 18"));
  assert.equal(fit.groups[1].changes[4].week_range, "<p><span>Week 19</span></p>");
  assert.equal(fit.groups[0].changes[3].content_area, "Project");
  assert.equal(fit.groups[0].changes[4].content_area, "<p><span>CARE WEEK</span></p>");
  assert.equal(fit.groups[0].changes[0]._rowId, "p1");
  assert.equal(fit.groups[0].metadata.scheduleBundle.length, 2);
  assert.deepEqual(fit.groups[0].metadata.contextReadKeys, ["learning_plan", "course_outline"]);
  // The caller's contents are never mutated.
  assert.deepEqual(contents, snapshot);
  assert.equal(fit.groups[0].changes[0].content_area, snapshot.learning_plan[0].content_area);
});

test("fit works when the template has no course-outline section", () => {
  const contents = rows();
  delete contents.course_outline;
  const planOnly = { ...structure, loops: structure.loops.filter(loop => loop.name !== "course_outline") };
  const fit = buildScheduleFit({ currentContents: contents, structure: planOnly, termWeeks: 19 });

  assert.equal(fit.outlineKey, null);
  assert.equal(fit.groups.length, 1);
  assert.deepEqual(fit.groups[0].metadata.scheduleBundle.map(entry => entry.sectionKey), ["learning_plan"]);
  assert.equal(fit.groups[0].changes[3].time_frame_contact_hours, "<p><span>Weeks 10 – 18</span></p>");
  assert.equal(fit.groups[0].changes[4].time_frame_contact_hours, "<p><span>Week 19</span></p>");
});

test("fit refuses a template with more than one course-outline section", () => {
  const duplicated = {
    ...structure,
    loops: [...structure.loops, { ...structure.loops[1], name: "course_outline_2" }],
  };
  assert.throws(
    () => buildScheduleFit({ currentContents: rows(), structure: duplicated, termWeeks: 19 }),
    /more than one confirmed course-outline/,
  );
});

test("week cell rewriting preserves HTML and contact-hour affixes", () => {
  assert.equal(
    rewriteWeekCell('<p style="margin:0"><span>Week 17 (5 ContactHrs.: 2 Lec, 3 Lab)</span></p>', 17, 18),
    '<p style="margin:0"><span>Weeks 17 – 18 (5 ContactHrs.: 2 Lec, 3 Lab)</span></p>',
  );
  assert.equal(rewriteWeekCell("<p>Week 18</p>", 19, 19), "<p>Week 19</p>");
  assert.equal(rewriteWeekCell("<p>CARE WEEK</p>", 19, 19), null);
});

test("fit refuses a term that already fits, an over-term schedule, and a gap", () => {
  assert.equal(buildScheduleFit({ currentContents: rows(), structure, termWeeks: 18 }).unchanged, true);
  assert.throws(() => buildScheduleFit({ currentContents: rows(), structure, termWeeks: 17 }), /past the 17-week term/);

  const gapped = rows();
  gapped.learning_plan[1].time_frame_contact_hours = "<p>Weeks 3 – 8</p>";
  gapped.course_outline[1].week_range = "<p>Weeks 3 – 8</p>";
  assert.throws(() => buildScheduleFit({ currentContents: gapped, structure, termWeeks: 19 }), /gap or overlap/);
});

test("fit extends a final topic when the schedule has no trailing CARE row", () => {
  const contents = rows();
  contents.learning_plan[4].content_area = "Final topic";
  contents.course_outline[4].learning_content = "Final topic";
  const fit = buildScheduleFit({ currentContents: contents, structure, termWeeks: 19 });

  assert.equal(fit.groups[0].changes[3].time_frame_contact_hours, "<p><span>Weeks 10 – 17</span></p>");
  assert.equal(fit.groups[0].changes[4].time_frame_contact_hours, "<p><span>Weeks 18 – 19</span></p>");
  assert.equal(fit.groups[1].changes[4].week_range, "<p><span>Weeks 18 – 19</span></p>");
  assert.deepEqual(fit.constraints.careWeeks, [9]);
  assert.equal(fit.groups[0].metadata.scheduleFit.movedWeek, null);
});

test("fit refuses a mismatched outline", () => {
  const mismatched = rows();
  mismatched.course_outline[0].week_range = "<p><span>Weeks 1 – 2</span></p>";
  mismatched.course_outline[1].week_range = "<p><span>Weeks 3 – 8</span></p>";
  assert.throws(() => buildScheduleFit({ currentContents: mismatched, structure, termWeeks: 19 }), /row-for-row/);
});

// ---------------------------------------------------------------------------
// Explicit CARE normalization (schedule_fit request flag). The fixtures below
// mirror the 12-row learning plan of the live 19-week draft: CARE at Week 9 and
// Week 18 (fresh) / Week 19 (already complete).
// ---------------------------------------------------------------------------

const FRESH_WEEKS = [
  "Week 1", "Week 2 – 3", "Week 4", "Week 5 – 6", "Week 7 – 8", "Week 9",
  "Week 10 - 11", "Week 12", "Week 13 – 14", "Week 15 – 16", "Week 17", "Week 18",
];
// Unchanged rows keep their original (byte-identical) week cell; only the
// five rows that move are rewritten into the canonical "Weeks a – b" form.
const ALIGNED_WEEKS = [
  "Week 1", "Week 2 – 3", "Week 4", "Week 5 – 6", "Weeks 7 – 9", "Week 10",
  "Weeks 11 – 12", "Week 13", "Weeks 14 – 15", "Weeks 16 – 17", "Week 18", "Week 19",
];

function draftFrom(weeks, careRows, courseOutline = weeks) {
  const care = new Set(careRows);
  return {
    learning_plan: weeks.map((week, index) => ({
      _rowId: `p${index + 1}`,
      time_frame_contact_hours: `<p><span>${week}</span></p>`,
      content_area: care.has(index + 1) ? "<p><span>CARE WEEK</span></p>" : `Topic ${index + 1} &amp; rich <b>content</b>`,
      assessment_tasks: `<p>Midterm exam evidence row ${index + 1}</p>`,
      references: `REF-${index + 1}`,
    })),
    course_outline: courseOutline.map((week, index) => ({
      week_range: `<p><span>${week}</span></p>`,
      learning_content: care.has(index + 1) ? "<p><span>CARE WEEK</span></p>" : `Topic ${index + 1} &amp; rich <b>content</b>`,
    })),
  };
}

function weekText(value) {
  return String(value).replace(/<[^>]*>/g, "");
}

function assertContentPreserved(before, fit) {
  for (const [section, field] of [["learning_plan", "time_frame_contact_hours"], ["course_outline", "week_range"]]) {
    const group = fit.groups.find(candidate => candidate.targetSection === section);
    assert.equal(group.changes.length, before[section].length);
    group.changes.forEach((row, index) => {
      assert.deepEqual({ ...row, [field]: before[section][index][field] }, before[section][index]);
    });
  }
}

function assertProposalValid(before, fit) {
  const validation = validateProposal({ groups: fit.groups }, before, { structure, constraintGroups: true });
  assert.deepEqual(validation.errors, []);
  assert.equal(validation.valid, true);
}

test("care target follows the settings-derived midterm formula", () => {
  assert.deepEqual(careTargetsFor(18), [10, 18]);
  assert.deepEqual(careTargetsFor(19), [10, 19]);
  assert.deepEqual(careTargetsFor(20), [11, 20]);
});

test("normalizeCare relayouts a fresh 18/19 draft to CARE 10/19", () => {
  const contents = draftFrom(FRESH_WEEKS, [6, 12]);
  const before = structuredClone(contents);
  const fit = buildScheduleFit({ currentContents: contents, structure, termWeeks: 19, normalizeCare: true });

  assert.equal(fit.unchanged, false);
  assert.equal(fit.outlineKey, "course_outline");
  assert.deepEqual(fit.constraints, { termWeeks: 19, careWeeks: [10, 19] });
  assert.deepEqual(fit.planRows.map(row => weekText(row.time_frame_contact_hours)), ALIGNED_WEEKS);
  assert.deepEqual(fit.outlineRows.map(row => weekText(row.week_range)), ALIGNED_WEEKS);
  assert.equal(fit.groups.length, 2);
  assert.deepEqual(fit.groups[0].metadata.scheduleFit.careTargets, [10, 19]);
  assert.equal(fit.groups[0].metadata.scheduleFit.careRelayout.shrunkRow, null);
  assertContentPreserved(before, fit);
  assertProposalValid(before, fit);
  assert.deepEqual(contents, before, "caller contents must not be mutated");
});

test("normalizeCare relays out an already-complete 19/19 draft (CARE 9/19)", () => {
  const weeks = [...FRESH_WEEKS];
  weeks[10] = "Weeks 17 – 18";
  weeks[11] = "Week 19";
  const contents = draftFrom(weeks, [6, 12]);
  const before = structuredClone(contents);
  const fit = buildScheduleFit({ currentContents: contents, structure, termWeeks: 19, normalizeCare: true });

  assert.deepEqual(fit.constraints.careWeeks, [10, 19]);
  assert.deepEqual(fit.planRows.map(row => weekText(row.time_frame_contact_hours)), ALIGNED_WEEKS);
  // The only shrinking row is the final topic (Weeks 17 – 18 -> Week 18).
  assert.equal(fit.groups[0].metadata.scheduleFit.careRelayout.shrunkRow, 11);
  assertContentPreserved(before, fit);
  assertProposalValid(before, fit);
});

test("normalizeCare is a no-op when CARE is already at Weeks 10 and 19", () => {
  const aligned = buildScheduleFit({
    currentContents: draftFrom(FRESH_WEEKS, [6, 12]), structure, termWeeks: 19, normalizeCare: true,
  });
  const contents = {
    learning_plan: aligned.planRows,
    course_outline: aligned.outlineRows,
  };
  const fit = buildScheduleFit({ currentContents: contents, structure, termWeeks: 19, normalizeCare: true });
  assert.equal(fit.unchanged, true);
  assert.deepEqual(fit.groups, []);
  assert.deepEqual(fit.planRows, contents.learning_plan);
  assert.deepEqual(fit.outlineRows, contents.course_outline);
});

test("normalizeCare fails closed on unexpected CARE layouts without a partial proposal", () => {
  const variants = [
    [draftFrom(FRESH_WEEKS, [5, 6, 12]), /exactly two CARE rows/],
    [draftFrom(FRESH_WEEKS, []), /exactly two CARE rows/],
  ];
  const lateWeeks = ["Week 1", "Week 2 – 3", "Week 4", "Week 5 – 6", "Weeks 7 – 9", "Week 10",
    "Week 11", "Week 12", "Week 13 – 14", "Weeks 15 – 16", "Week 17 – 18", "Week 19"];
  variants.push([draftFrom(lateWeeks, [7, 12]), /after the standard Week 10/]);
  const outOfReach = ["Week 1", "Week 2 – 3", "Week 4", "Week 5 – 6", "Week 7 – 8", "Week 9",
    "Week 10 - 11", "Week 12", "Week 13 – 14", "Week 15", "Week 16", "Week 17"];
  variants.push([draftFrom(outOfReach, [6, 12]), /cannot be reached by shifting/]);

  for (const [contents, pattern] of variants) {
    const before = structuredClone(contents);
    assert.throws(() => buildScheduleFit({
      currentContents: contents, structure, termWeeks: 19, normalizeCare: true,
    }), pattern);
    assert.deepEqual(contents, before);
  }
});

test("SCHEDULE_CARE_ALIGN=false keeps the legacy fit byte-identical", () => {
  const contents = draftFrom(FRESH_WEEKS, [6, 12]);
  const legacy = buildScheduleFit({ currentContents: contents, structure, termWeeks: 19 });
  const previous = process.env.SCHEDULE_CARE_ALIGN;
  process.env.SCHEDULE_CARE_ALIGN = "false";
  try {
    const killed = buildScheduleFit({ currentContents: contents, structure, termWeeks: 19, normalizeCare: true });
    assert.deepEqual(killed, legacy);
    assert.deepEqual(killed.constraints.careWeeks, [9, 19]);
  } finally {
    if (previous === undefined) delete process.env.SCHEDULE_CARE_ALIGN;
    else process.env.SCHEDULE_CARE_ALIGN = previous;
  }
});

