"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { buildScheduleFit, rewriteWeekCell } = require("../src/modules/ai/generation/schedule-fit");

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
      { week_range: "<p><span>Week 9</span></p>", learning_content: "CARE WEEK" },
      { week_range: "<p><span>Weeks 10 – 17</span></p>", learning_content: "Project" },
      { week_range: "<p><span>Week 18</span></p>", learning_content: "CARE WEEK" },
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

test("fit refuses a mismatched outline and a final row that is not CARE", () => {
  const mismatched = rows();
  mismatched.course_outline[0].week_range = "<p><span>Weeks 1 – 2</span></p>";
  mismatched.course_outline[1].week_range = "<p><span>Weeks 3 – 8</span></p>";
  assert.throws(() => buildScheduleFit({ currentContents: mismatched, structure, termWeeks: 19 }), /row-for-row/);

  const noCare = rows();
  noCare.learning_plan[4].content_area = "Final topic";
  noCare.course_outline[4].learning_content = "Final topic";
  assert.throws(() => buildScheduleFit({ currentContents: noCare, structure, termWeeks: 19 }), /not a CARE week/);
});
