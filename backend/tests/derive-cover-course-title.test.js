"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const { deriveClassification } = require(
  path.resolve(__dirname, "..", "src", "modules", "templates", "analysis", "derive-classification.js"),
);
const { addCoverCourseTitleVariable } = require(
  path.resolve(__dirname, "..", "src", "modules", "templates", "analysis", "derive", "cover-course-title.js"),
);
const { buildSlotManifest } = require(
  path.resolve(__dirname, "..", "src", "modules", "templates", "builder", "template-compiler.js"),
);
const { applyCourseMetadataToContents } = require(
  path.resolve(__dirname, "..", "src", "modules", "templates", "structure", "course-metadata.js"),
);

function paragraph(blockId, bodyIndex, fullText) {
  return {
    blockId,
    type: "paragraph",
    bodyIndex,
    fullText,
    align: "center",
    indLeft: 0,
  };
}

test("maps a repeated course title in the cover stack to the course-title binding", () => {
  const result = {
    variables: [
      { name: "course_title", binding: "course_title", valueSource: "course", source: { blockId: "tbl_course" } },
      { name: "semester_academic_year", binding: "semester", valueSource: "course", source: { blockId: "p_term", sectionTitle: "SYLLABUS" } },
    ],
    lockedFields: [{ name: "course_title", value: "<p><strong>Capstone Project 2</strong></p>" }],
  };
  const structure = {
    sections: [
      paragraph("p_heading", 20, "SYLLABUS"),
      paragraph("p_connector", 21, "IN"),
      paragraph("p_cover_title", 22, "CAPSTONE PROJECT 2"),
      paragraph("p_term", 23, "1st Semester, AY 2026 - 2027"),
      { blockId: "tbl_course", type: "table", bodyIndex: 24 },
    ],
  };

  assert.equal(addCoverCourseTitleVariable(result, structure), true);
  const mapped = result.variables.find((variable) => variable.name === "course_title_cover");
  assert.equal(mapped.binding, "course_title");
  assert.equal(mapped.valueSource, "course");
  assert.equal(mapped.locked, true);
  assert.equal(mapped.source.blockId, "p_cover_title");
  assert.equal(mapped.source.bodyIndex, 22);
  assert.equal(mapped.source.sectionTitle, "SYLLABUS");
});

test("does not map a title from another layout or an unrelated nearby paragraph", () => {
  const result = {
    variables: [
      { name: "course_title", binding: "course_title", source: { blockId: "tbl_course" } },
      { name: "semester", binding: "semester", source: { blockId: "p_term" } },
    ],
    lockedFields: [{ name: "course_title", value: "Capstone Project 2" }],
  };
  const structure = {
    sections: [
      { ...paragraph("p_cover_title", 22, "CAPSTONE PROJECT 2"), align: "left" },
      paragraph("p_term", 23, "1st Semester, AY 2026 - 2027"),
      paragraph("p_other", 24, "Course title repeated in prose"),
      { blockId: "tbl_course", type: "table", bodyIndex: 25 },
    ],
  };

  assert.equal(addCoverCourseTitleVariable(result, structure), false);
  assert.equal(result.variables.length, 2);
});

test("leaves a course-title paragraph alone when analysis already mapped it", () => {
  const result = {
    variables: [
      { name: "course_title", binding: "course_title", source: { blockId: "tbl_course" } },
      { name: "course_title_cover", binding: "course_title", source: { blockId: "p_cover_title" } },
      { name: "semester", binding: "semester", source: { blockId: "p_term" } },
    ],
    lockedFields: [{ name: "course_title", value: "Capstone Project 2" }],
  };
  const structure = {
    sections: [
      paragraph("p_cover_title", 22, "CAPSTONE PROJECT 2"),
      paragraph("p_term", 23, "1st Semester, AY 2026 - 2027"),
      { blockId: "tbl_course", type: "table", bodyIndex: 24 },
    ],
  };

  assert.equal(addCoverCourseTitleVariable(result, structure), false);
  assert.equal(result.variables.length, 3);
});

test("keeps the cover title mapped through classification and residual cleanup", () => {
  const structure = {
    sections: [
      paragraph("p_heading", 20, "SYLLABUS"),
      paragraph("p_connector", 21, "IN"),
      paragraph("p_cover_title", 22, "CAPSTONE PROJECT 2"),
      paragraph("p_term", 23, "1st Semester, AY 2026 - 2027"),
      { blockId: "tbl_course", type: "table", bodyIndex: 24, fullText: "COURSE name : Capstone Project 2" },
    ],
  };
  const result = deriveClassification({
    variables: [
      { name: "course_title", binding: "course_title", valueSource: "course", source: { blockId: "tbl_course" } },
      { name: "semester_academic_year", binding: "semester", valueSource: "course", source: { blockId: "p_term" } },
    ],
    loops: [],
    lockedFields: [{ name: "course_title", value: "<p><strong>Capstone Project 2</strong></p>" }],
  }, structure);

  const coverTitle = result.variables.find((variable) => variable.name === "course_title_cover");
  assert.equal(coverTitle?.binding, "course_title");
  assert.equal(coverTitle?.source.blockId, "p_cover_title");
  assert.ok(!result.removeBodyIndices?.includes(22));

  const manifest = buildSlotManifest(result);
  assert.ok(manifest.slots.scalars.some((slot) =>
    slot.name === "course_title_cover" && slot.source.blockId === "p_cover_title",
  ));
  const contents = applyCourseMetadataToContents({}, result, { course: { title: "Capstone Project 2" } });
  assert.equal(contents.course_title_cover, "Capstone Project 2");
});
