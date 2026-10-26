const test = require("node:test");
const assert = require("node:assert/strict");
const { prisma } = require("../src/shared/lib/db");
const sdg = require("../src/modules/sdg");
const { getSdgRecommendationEvidence, COURSE_DESCRIPTION_EVIDENCE, COURSE_SDG_SELECTION, Syllabus } = require("@syllabus-system/shared");

function mockPrismaMethod(context, model, method, implementation) {
  const original = model[method];
  const mock = context.mock.fn(implementation);
  model[method] = mock;
  context.after(() => { model[method] = original; });
  return mock;
}

test("creation requires official course SDGs even when the template has no SDG field", () => {
  assert.throws(() => sdg.assertCourseSdgSelection({}, {}, {}), /at least one course SDG/);
  assert.throws(() => sdg.assertCourseSdgSelection({}, { [COURSE_SDG_SELECTION]: ["SDG99"] }, {}), /official catalog/);
  assert.deepEqual(sdg.assertCourseSdgSelection({}, { [COURSE_SDG_SELECTION]: ["SDG9"] }, {}), ["SDG9"]);
  assert.doesNotThrow(() => sdg.resolveTopicSdgs({}, {}, []));
});

test("evidence supports imported descriptions, confirmed topics, database fallback and legacy metadata", () => {
  const structure = { variables: [{ name: "overview", binding: "course_description" }], loops: [{ name: "lessons", semantic: { role: "learning_plan", confirmed: true }, fields: [{ name: "topic", semantic: { role: "learning_content", confirmed: true } }] }] };
  assert.equal(getSdgRecommendationEvidence(structure, { overview: "<p>&nbsp;</p>" }).hasEvidence, false);
  assert.equal(getSdgRecommendationEvidence(structure, { overview: "Imported course description" }, "Database description").description, "Imported course description");
  assert.equal(getSdgRecommendationEvidence(structure, {}, "Database description").description, "Database description");
  assert.deepEqual(getSdgRecommendationEvidence(structure, { lessons: [{ topic: "Web accessibility" }] }).topics, ["Web accessibility"]);
  assert.equal(getSdgRecommendationEvidence({}, { [COURSE_DESCRIPTION_EVIDENCE]: "Legacy syllabus description" }).hasEvidence, true);
  assert.equal(Syllabus.shape.courseDescription.safeParse("x".repeat(20001)).success, false);
});

test("creation recommendations authorize the assignment and use database evidence without creating a draft", async t => {
  mockPrismaMethod(t, prisma.curriculumCourse, "findUnique", async () => ({ course: { title: "Web Systems" }, courseDescription: "Database web description", instructors: [{ id: "assigned" }], curriculum: { programId: "program" } }));
  const recommend = t.mock.method(sdg, "suggestCourseSdgs", async input => ({ suggestions: [], evidence: input }));
  const create = mockPrismaMethod(t, prisma.syllabus, "create", async () => { throw new Error("Must not create a draft"); });
  const servicePath = require.resolve("../src/modules/syllabus/services/sdg-suggestions.service");
  delete require.cache[servicePath];
  t.after(() => { delete require.cache[servicePath]; });
  const { suggestCreationSdgs } = require(servicePath);
  const result = await suggestCreationSdgs({ courseId: "course", curriculumId: "curriculum" }, { id: "assigned", role: "INSTRUCTOR" });
  assert.equal(result.evidence.description, "Database web description");
  assert.equal(result.evidence.title, "Web Systems");
  const edited = await suggestCreationSdgs({ courseId: "course", curriculumId: "curriculum", courseDescription: "Syllabus-only wording" }, { id: "assigned", role: "INSTRUCTOR" });
  assert.equal(edited.evidence.description, "Syllabus-only wording");
  await assert.rejects(suggestCreationSdgs({ courseId: "course", curriculumId: "curriculum" }, { id: "other", role: "INSTRUCTOR" }), /not assigned/);
  assert.equal(recommend.mock.calls.length, 2);
  assert.equal(create.mock.calls.length, 0);
});

test("confirmed topic SDGs remain restricted to course selections", () => {
  const structure = { loops: [{ name: "lessons", semantic: { id: "plan", role: "learning_plan", confirmed: true }, fields: [{ name: "topic", semantic: { id: "topic", role: "learning_content", confirmed: true } }] }] };
  assert.throws(() => sdg.resolveTopicSdgs({ lessons: [{ topic: "Infrastructure", _sdgIds: '["SDG9"]' }] }, structure, ["SDG4"]), /must belong/);
});

test("new drafts persist syllabus-only description overrides after managed defaults resolve", async t => {
  let legacy = false;
  const settings = require("../src/modules/settings");
  const standards = require("../src/modules/syllabus/services/standards.service");
  t.mock.method(settings, "getSettings", async () => ({ defaultTemplateId: "template", academicYear: "2026-2027", semester: "1st Semester" }));
  t.mock.method(settings, "assertSyllabusWindowOpen", async () => {});
  mockPrismaMethod(t, prisma.template, "findFirst", async () => ({ id: "template", structure: { variables: legacy ? [] : [{ name: "overview", binding: "course_description", valueSource: "course", locked: false }], loops: [] }, lockedFields: {} }));
  mockPrismaMethod(t, prisma.courses, "findUnique", async () => ({ title: "Web Systems", courseCode: "WEB101", units: 3, classes: [] }));
  mockPrismaMethod(t, prisma.curriculumCourse, "findUnique", async () => ({ semester: "1st Semester", yearLevel: [1], courseDescription: "Database description", instructors: [{ id: "assigned" }], curriculum: { program: { id: "program", name: "Computing" } } }));
  mockPrismaMethod(t, prisma.syllabus, "findFirst", async () => null);
  t.mock.method(standards, "resolveSyllabusStandards", async ({ contents }) => ({ contents: legacy ? contents : { overview: "Database description" }, snapshot: legacy ? null : { managedValues: { overview: "Database description" }, choiceSelections: { [COURSE_SDG_SELECTION]: ["SDG9"] } }, selectedProgramOutcomes: [] }));
  const create = mockPrismaMethod(t, prisma.syllabus, "create", async ({ data }) => data);
  const servicePath = require.resolve("../src/modules/syllabus/syllabus.service");
  delete require.cache[servicePath];
  t.after(() => { delete require.cache[servicePath]; });
  const { createDraft } = require(servicePath);
  const result = await createDraft({ templateId: "template", courseId: "course", curriculumId: "curriculum", courseDescription: "Edited description", choiceSelections: { [COURSE_SDG_SELECTION]: ["SDG9"] } }, { creatorId: "admin", actor: { id: "admin", role: "ADMIN" } });
  const saved = create.mock.calls[0].arguments[0].data;
  assert.equal(saved.contents.overview, "Edited description");
  assert.equal(saved.standardsSnapshot.managedValues.overview, "Database description");
  assert.deepEqual(saved.choiceSelections[COURSE_SDG_SELECTION], ["SDG9"]);
  assert.ok(result);
  await assert.rejects(createDraft({ templateId: "template", courseId: "course", curriculumId: "curriculum", choiceSelections: {} }, { creatorId: "admin", actor: { id: "admin", role: "ADMIN" } }), /at least one course SDG/);
  assert.equal(create.mock.calls.length, 1);
  legacy = true;
  await createDraft({ templateId: "template", courseId: "course", curriculumId: "curriculum", courseDescription: "Legacy evidence", choiceSelections: { [COURSE_SDG_SELECTION]: ["SDG9"] } }, { creatorId: "admin", actor: { id: "admin", role: "ADMIN" } });
  const legacySaved = create.mock.calls[1].arguments[0].data;
  assert.equal(legacySaved.contents[COURSE_DESCRIPTION_EVIDENCE], "Legacy evidence");
  assert.deepEqual(legacySaved.choiceSelections[COURSE_SDG_SELECTION], ["SDG9"]);
  assert.equal(legacySaved.standardsSnapshot, undefined);
});

test("submission blocks missing SDGs before status changes, including legacy templates", async t => {
  const settings = require("../src/modules/settings");
  const standards = require("../src/modules/syllabus/services/standards.service");
  t.mock.method(settings, "assertSyllabusWindowOpen", async () => {});
  t.mock.method(standards, "persistResolvedStandards", async () => ({}));
  mockPrismaMethod(t, prisma.user, "findUnique", async () => ({ role: "ADMIN" }));
  const current = { id: "draft", status: "DRAFT", archived: false, creatorId: "admin", instructors: [], template: { structure: {} }, contents: {}, choiceSelections: {} };
  const update = t.mock.fn(async () => ({ status: "PENDING" }));
  const transaction = { syllabus: { findUnique: async () => current, update }, activityLogs: { create: async () => ({}) } };
  mockPrismaMethod(t, prisma, "$transaction", async callback => callback(transaction));
  const { submitForReview } = require("../src/modules/syllabus/services/approval.service");
  await assert.rejects(submitForReview({ syllabusId: "draft", actorId: "admin" }), /at least one course SDG/);
  assert.equal(update.mock.calls.length, 0);
  current.choiceSelections = { [COURSE_SDG_SELECTION]: ["SDG9"] };
  assert.equal((await submitForReview({ syllabusId: "draft", actorId: "admin" })).status, "PENDING");
  assert.equal(update.mock.calls.length, 1);
});
