const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { prisma } = require("../src/shared/lib/db");
const { resolveSyllabusStandards, persistResolvedStandards } = require("../src/modules/syllabus/services/standards.service");

const enabled = process.env.RUN_STANDARD_FIELDS_INTEGRATION === "true";

test("preview database resolves program, course, choice and frozen review standards", { skip: !enabled }, async () => {
  const database = new URL(process.env.DATABASE_URL);
  assert.equal(process.env.PREVIEW_MODE, "true");
  assert.match(database.pathname, /syllabus_standard_fields_preview$/);
  assert.ok(["localhost", "127.0.0.1"].includes(database.hostname));
  const rollback = new Error("Rollback preview verification");
  const id = `verification-${randomUUID()}`;
  const outcomes = [{ id: `${id}-po`, code: "PO7", text: "Solve computing problems", indicators: [{ id: `${id}-pi`, code: "PI7", text: "Apply an appropriate method" }] }];
  const structure = {
    variables: [
      { name: "chair", binding: "program_chair_name", valueSource: "program" },
      { name: "dean", binding: "dean_name", valueSource: "program" },
      { name: "formula", binding: "grading_computation", valueSource: "grading" },
      { name: "sdgs", binding: "sdg_focus", valueSource: "choice", required: true },
    ],
    loops: [
      { name: "outcomes", fields: [
        { name: "po", binding: "program_outcomes", valueSource: "program" },
        { name: "pi", binding: "program_indicators", valueSource: "program" },
        { name: "activity", valueSource: "user" },
      ] },
      { name: "weights", binding: "grading_system", valueSource: "grading", fields: [{ name: "criterion", cellIndex: 0 }, { name: "percentage", cellIndex: 1 }] },
    ],
  };
  try {
    await prisma.$transaction(async tx => {
      await tx.program.create({ data: { id, name: "Verification Computing" } });
      await tx.curriculum.create({ data: { id, name: "Verification Curriculum", programId: id } });
      await tx.courses.create({ data: { id, courseCode: "VERIFY101", title: "Verification Course", units: 3, classes: { create: [{ type: "LECTURE", hours: 3 }] } } });
      await tx.curriculumCourse.create({ data: { curriculumId: id, courseId: id, yearLevel: [1], semester: "1st Semester" } });
      await tx.programSyllabusSettings.create({ data: { programId: id, outcomes, chair: { name: "Original Chair", designation: "Program Chair" } } });
      await tx.systemSettings.upsert({ where: { id: "default" }, create: { sharedSignatories: { dean: { name: "Verification Dean", designation: "Dean" } } }, update: { sharedSignatories: { dean: { name: "Verification Dean", designation: "Dean" } } } });
      const template = await tx.template.create({ data: { id, name: "Verification Managed Layout", path: "/unused-verification.docx", version: 1, structure } });
      const draft = await tx.syllabus.create({ data: { templateId: id, courseId: id, curriculumId: id, academicYear: "2026-2027", semester: "1st Semester", yearLevel: 1, contents: {}, selectedProgramOutcomes: [] } });
      const initial = await resolveSyllabusStandards({ ...draft, template }, {
        client: tx, strict: true, selectedProgramOutcomeIds: [outcomes[0].id], choiceSelections: { sdgs: ["SDG4"] },
      });
      assert.deepEqual(initial.contents.weights.map(row => row.percentage), ["50%", "30%", "20%", "100%"]);
      assert.equal(initial.contents.chair, "Original Chair");
      assert.equal(initial.contents.outcomes[0].pi, "<p><strong>PI1:</strong> Apply an appropriate method</p>");
      assert.equal(initial.contents.sdgs, "SDG 4: Quality Education");
      initial.contents.outcomes[0].activity = "Keep this authored exercise";
      await tx.syllabus.update({ where: { id: draft.id }, data: { contents: initial.contents, standardsSnapshot: initial.snapshot, choiceSelections: initial.snapshot.choiceSelections } });

      await tx.classComponent.create({ data: { courseId: id, type: "LAB", hours: 3 } });
      await tx.programSyllabusSettings.update({ where: { programId: id }, data: { revision: { increment: 1 }, chair: { name: "New Chair", designation: "Program Chair" } } });
      const refreshed = await persistResolvedStandards(draft.id, { client: tx, strict: true });
      assert.equal(refreshed.contents.chair, "New Chair");
      assert.deepEqual(refreshed.contents.weights.map(row => row.percentage), ["40%", "30%", "30%", "100%"]);
      assert.equal(refreshed.contents.outcomes[0].activity, "Keep this authored exercise");
      await assert.rejects(persistResolvedStandards(draft.id, { client: tx, standardsRevision: initial.context.revision }), error => error.status === 409);
      await assert.rejects(persistResolvedStandards(draft.id, { client: tx, selectedProgramOutcomeIds: ["foreign-program-po"] }), error => error.status === 400);
      await assert.rejects(persistResolvedStandards(draft.id, { client: tx, choiceSelections: { sdgs: ["forged-sdg"] } }), error => error.status === 400);

      await tx.syllabus.update({ where: { id: draft.id }, data: { status: "PENDING" } });
      await tx.programSyllabusSettings.update({ where: { programId: id }, data: { revision: { increment: 1 }, chair: { name: "Future Chair", designation: "Program Chair" } } });
      await tx.classComponent.deleteMany({ where: { courseId: id, type: "LAB" } });
      const frozen = await persistResolvedStandards(draft.id, { client: tx });
      assert.equal(frozen.context, null);
      assert.equal(frozen.contents.chair, "New Chair");
      assert.equal(frozen.contents.weights[0].percentage, "40%");
      await tx.syllabus.update({ where: { id: draft.id }, data: { status: "REVISION" } });
      const revision = await persistResolvedStandards(draft.id, { client: tx, strict: true });
      assert.equal(revision.contents.chair, "Future Chair");
      assert.equal(revision.contents.weights[0].percentage, "50%");
      throw rollback;
    }, { timeout: 30000 });
  } catch (error) {
    if (error !== rollback) throw error;
  } finally {
    await prisma.$disconnect();
  }
});
