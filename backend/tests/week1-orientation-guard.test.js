"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  enforceWeek1Orientation,
  descriptionNamesIntro,
  isOrientationText,
  similarTopic,
} = require("../src/modules/ai/generation/week1-orientation-guard");

const IT101_DESC = "This course provides an overview of the computing industry and the Information Technology profession, covering fundamental concepts of computer systems and software.";
const ITA315_DESC = "This course is designed to give an introductory knowledge to conduct a systematic investigation of a problem. The students will gain an overview of research processes, design, ethics, methodologies and techniques.";
const LIS3111_DESC = "Indexing and Abstracting covers the fundamental concepts, methods, and tools of the subject and prepares students for more advanced coursework in Indexing and Abstracting.";
const IT4113_DESC = "This course is the culmination of the accumulated educational experiences of the students in a single original research project subject to faculty mentor supervision and two oral examinations.";

function structure() {
  return {
    variables: [],
    loops: [
      {
        name: "learning_plan", label: "Learning Plan",
        semantic: { confirmed: true, role: "learning_plan" },
        fields: [
          { name: "time_frame", label: "Time Frame", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
          { name: "content_area", label: "Content Area", binding: "learning_content", semantic: { confirmed: true, role: "learning_content" } },
          { name: "desired_learning_outcomes", label: "Desired Learning Outcomes", semantic: { confirmed: true, role: "learning_outcome" } },
          { name: "references", label: "References", binding: "references", semantic: { confirmed: true, role: "references" } },
        ],
      },
      {
        name: "course_outline", label: "Course Outline",
        semantic: { confirmed: true, role: "course_outline" },
        fields: [
          { name: "time_frame", label: "Time Frame", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
          { name: "learning_content", label: "Learning Content", binding: "learning_content", semantic: { confirmed: true, role: "learning_content" } },
        ],
      },
      {
        name: "course_outcomes", label: "Course Outcomes",
        semantic: { confirmed: true, role: "course_outcomes" },
        fields: [{ name: "course_outcome", label: "Course Outcome", semantic: { confirmed: true, role: "course_outcome" } }],
      },
    ],
  };
}

function topicCell(title, bullets, sdg = true) {
  return `<p><strong>${title}</strong></p><ul>${bullets.map((b) => `<li>${b}</li>`).join("")}</ul>${sdg ? '<p data-sdg-focus="true"><strong>SDG Focus:</strong><br>(4) Quality Education</p>' : ""}`;
}

function suggestion({ week1Content, week1Dlo = "<p>Recognize VMGO and policies.</p>", week2Content = topicCell("History of Computing", ["Early computing devices", "Timeline of milestones"]) }) {
  return {
    course_outcomes: [{ course_outcome: "CO1: Explain computing fundamentals." }],
    learning_plan: [
      { time_frame: "Week 1", content_area: week1Content, desired_learning_outcomes: week1Dlo, references: "" },
      { time_frame: "Weeks 2-3", content_area: week2Content, desired_learning_outcomes: "<ol><li>Describe early computing devices.</li><li>Trace major milestones.</li></ol>", references: "Book A 2023." },
    ],
    course_outline: [
      { time_frame: "Week 1", learning_content: week1Content },
      { time_frame: "Weeks 2-3", learning_content: week2Content },
    ],
  };
}

function run(input, description, extra = {}) {
  return enforceWeek1Orientation({ suggestion: input, structure: structure(), courseDescription: description, ...extra });
}

const ORIENTATION_BULLETS = [
  "Course requirements, grading system, and classroom policies",
  "Institutional vision, mission, and goals",
];

test("description classification is evidence-based, not course-name based", () => {
  assert.equal(descriptionNamesIntro(IT101_DESC), true); // "overview of"
  assert.equal(descriptionNamesIntro(ITA315_DESC), true); // "introductory knowledge" / "overview of"
  assert.equal(descriptionNamesIntro(LIS3111_DESC), false); // generic scope statement
  assert.equal(descriptionNamesIntro(IT4113_DESC), false);
  assert.equal(descriptionNamesIntro(""), false);
  assert.equal(isOrientationText("Institutional vision, mission, and goals"), true);
  assert.equal(isOrientationText("Grading system and classroom policies"), true);
  assert.equal(isOrientationText("Definition and scope of indexing and abstracting"), false);
  assert.equal(similarTopic("Definition and scope of indexing", "Definition and scope of indexing"), true);
  assert.equal(similarTopic("Grading system", "History of computing"), false);
});

test("empty Week 1 is repaired to orientation-only, with a DLO and a matching outline", () => {
  const input = suggestion({ week1Content: "", week1Dlo: "" });
  const { suggestion: out, report } = run(input, LIS3111_DESC);
  const w1 = out.learning_plan[0];
  assert.match(w1.content_area, /<p><strong>Course Orientation<\/strong><\/p>/);
  assert.match(w1.content_area, /vision, mission, goals and objectives/i);
  assert.match(w1.content_area, /Grading system and classroom policies/i);
  assert.match(w1.desired_learning_outcomes, /institutional vision, mission, goals and objectives/i);
  assert.equal(out.course_outline[0].learning_content, w1.content_area);
  assert.equal(out.learning_plan[1].content_area, input.learning_plan[1].content_area);
  assert.equal(out.learning_plan[1].desired_learning_outcomes, input.learning_plan[1].desired_learning_outcomes);
  assert.equal(report.repaired.length, 1);
  assert.match(report.repaired[0].reasons.join(","), /empty/);
});

test("an SDG-only Week 1 cell is repaired while the SDG footer survives byte-for-byte", () => {
  const footer = '<p data-sdg-focus="true"><strong>SDG Focus:</strong><br>(4) Quality Education</p>';
  const input = suggestion({ week1Content: footer, week1Dlo: "" });
  const { suggestion: out } = run(input, LIS3111_DESC);
  assert.match(out.learning_plan[0].content_area, /<p><strong>Course Orientation<\/strong><\/p>/);
  assert.ok(out.learning_plan[0].content_area.endsWith(footer));
  assert.equal(out.course_outline[0].learning_content, out.learning_plan[0].content_area);
});

test("Week 1 duplicating Week 2 is stripped; orientation is kept; Week 2 is untouched", () => {
  const duplicateBullets = [...ORIENTATION_BULLETS, "History, types, and functions of indexes", "Development of indexing practice and services"];
  const input = suggestion({
    week1Content: topicCell("Course Orientation and Indexes", duplicateBullets),
    week2Content: topicCell("History, Types, and Functions of Indexes", ["Development of indexing practice and services", "Book indexes and periodical indexes"]),
  });
  const { suggestion: out, report } = run(input, IT101_DESC);
  const content = out.learning_plan[0].content_area;
  assert.match(content, /Course requirements, grading system, and classroom policies/);
  assert.doesNotMatch(content, /History, types, and functions of indexes/);
  assert.doesNotMatch(content, /Development of indexing practice and services/);
  assert.match(content, /data-sdg-focus/);
  assert.equal(out.learning_plan[1].content_area, input.learning_plan[1].content_area);
  assert.equal(out.course_outline[1].learning_content, input.course_outline[1].learning_content);
  assert.match(report.repaired[0].reasons.join(","), /duplicate-of-later-week/);
});

test("orientation plus a description-supported intro is kept byte-for-byte", () => {
  const content = topicCell("Course Orientation and the Computing Industry", [
    ...ORIENTATION_BULLETS,
    "Overview of the computing industry and the Information Technology profession",
    "Ethical and societal impacts of modern computing",
  ]);
  const input = suggestion({ week1Content: content });
  const { suggestion: out, report } = run(input, IT101_DESC);
  assert.equal(out.learning_plan[0].content_area, content);
  assert.equal(out.learning_plan[0].desired_learning_outcomes, input.learning_plan[0].desired_learning_outcomes);
  assert.equal(report.repaired.length, 0);
  assert.equal(report.issues.length, 0);
});

test("orientation plus an unsupported intro is reduced to orientation only", () => {
  const content = topicCell("Course Orientation and Fundamental Concepts of Indexing and Abstracting", [
    ...ORIENTATION_BULLETS,
    "Definition and scope of indexing and abstracting",
    "Role of indexes and abstracts in information access",
  ]);
  const input = suggestion({ week1Content: content });
  const { suggestion: out, report } = run(input, LIS3111_DESC);
  const content1 = out.learning_plan[0].content_area;
  assert.match(content1, /<p><strong>Course Orientation<\/strong><\/p>/);
  assert.match(content1, /Course requirements, grading system, and classroom policies/);
  assert.doesNotMatch(content1, /Definition and scope of indexing and abstracting/);
  assert.doesNotMatch(content1, /Role of indexes and abstracts/);
  assert.match(content1, /data-sdg-focus/);
  assert.match(report.repaired[0].reasons.join(","), /unsupported-intro/);
  assert.equal(out.course_outline[0].learning_content, content1);
  assert.equal(out.course_outline[1].learning_content, input.course_outline[1].learning_content);
});

test("a silent description yields orientation only", () => {
  const content = topicCell("Course Orientation and the Computing Industry", [...ORIENTATION_BULLETS, "Overview of the computing industry"]);
  const { suggestion: out } = run(suggestion({ week1Content: content }), "");
  assert.doesNotMatch(out.learning_plan[0].content_area, /Overview of the computing industry/);
  assert.match(out.learning_plan[0].content_area, /<p><strong>Course Orientation<\/strong><\/p>/);
});

test("outline Week 1 equals the repaired LP Week 1 and non-plan sections are untouched", () => {
  const content = topicCell("Course Orientation and Fundamental Concepts", [...ORIENTATION_BULLETS, "Definition and scope of the subject"]);
  const input = suggestion({ week1Content: content });
  const before = JSON.parse(JSON.stringify(input));
  const { suggestion: out, report } = run(input, LIS3111_DESC);
  assert.equal(out.course_outline[0].learning_content, out.learning_plan[0].content_area);
  assert.equal(JSON.stringify(out.course_outcomes), JSON.stringify(before.course_outcomes));
  assert.equal(out.learning_plan[1].references, before.learning_plan[1].references);
  assert.equal(Object.keys(out).sort().join(","), Object.keys(before).sort().join(","));
  assert.equal(report.issues.length, 0);
});

test("renamed labels and roles do not change the guard behaviour", () => {
  const alt = structure();
  alt.loops[0].name = "weekly_block";
  alt.loops[0].label = "Weekly Block";
  alt.loops[0].fields[0].name = "range";
  alt.loops[0].fields[1].name = "topics";
  const input = {
    weekly_block: [
      { range: "Week 1", topics: "", desired_learning_outcomes: "" },
      { range: "Week 2", topics: "Next topic", desired_learning_outcomes: "Next outcome" },
    ],
  };
  const { suggestion: out, report } = enforceWeek1Orientation({ suggestion: input, structure: alt, courseDescription: LIS3111_DESC });
  assert.match(out.weekly_block[0].topics, /<p><strong>Course Orientation<\/strong><\/p>/);
  assert.equal(out.weekly_block[1].topics, "Next topic");
  assert.equal(report.repaired.length, 1);
});

test("an unmappable plan emits a visible validation issue and leaves content alone", () => {
  const broken = structure();
  delete broken.loops[0].fields[0].binding;
  delete broken.loops[0].fields[0].semantic;
  const input = suggestion({ week1Content: "" });
  let lastEvent = null;
  const { suggestion: out, report } = enforceWeek1Orientation({
    suggestion: input, structure: broken, courseDescription: LIS3111_DESC,
    onEvent: (type, message) => { lastEvent = { type, message }; },
  });
  assert.equal(out.learning_plan[0].content_area, "");
  assert.equal(report.issues[0].reason, "unmapped_columns");
  assert.equal(lastEvent.type, "validation_issue");
  assert.match(lastEvent.message, /left as generated/);
});
