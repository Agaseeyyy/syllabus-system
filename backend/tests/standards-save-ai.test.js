const test = require("node:test");
const assert = require("node:assert/strict");
const { prisma } = require("../src/shared/lib/db");

// Quota/usage is exercised in ai-daily-quota.test.js; keep it inert here so
// the $queryRaw stub below is only seen by the draft-context code.
{
  const resolved = require.resolve("../src/modules/ai/quota");
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports: {
    admitGeneration: async () => ({ allowed: true, reserved: false, usageId: "usage-test" }),
    admissionError: () => null,
    attachUsageJob: async () => {},
    startUsage: async () => ({ id: "usage-test" }),
    finishUsage: async () => {},
    releaseQuota: async () => {},
  } };
}
const standardsService = require("../src/modules/syllabus/services/standards.service");
const settings = require("../src/modules/settings");

test("an in-flight draft save cannot replace the snapshot frozen by submission", async t => {
  let resumeSave;
  let signalResolution;
  const resolving = new Promise(resolve => { signalResolution = resolve; });
  const waitForSubmission = new Promise(resolve => { resumeSave = resolve; });
  const row = {
    id: "syllabus", status: "DRAFT", archived: false, creatorId: "teacher", instructors: [],
    updatedAt: new Date("2026-10-10T00:00:00Z"),
    template: { structure: { variables: [{ name: "chair", locked: true, valueSource: "program", binding: "program_chair_name" }], loops: [] } },
  };
  const originalFind = prisma.syllabus.findUnique;
  const originalUpdate = prisma.syllabus.update;
  t.after(() => { prisma.syllabus.findUnique = originalFind; prisma.syllabus.update = originalUpdate; });
  prisma.syllabus.findUnique = async () => ({ ...row });
  t.mock.method(standardsService, "resolveSyllabusStandards", async () => {
    signalResolution();
    await waitForSubmission;
    return { contents: { chair: "Old Chair" }, snapshot: { revision: "old" }, selectedProgramOutcomes: [] };
  });
  let attemptedWrite;
  prisma.syllabus.update = async ({ where, data }) => {
    attemptedWrite = where;
    if (where.status !== row.status || where.archived !== row.archived || where.updatedAt.getTime() !== row.updatedAt.getTime()) {
      throw Object.assign(new Error("Record no longer matches"), { code: "P2025" });
    }
    Object.assign(row, data);
    return { ...row };
  };
  const servicePath = require.resolve("../src/modules/syllabus/syllabus.service");
  delete require.cache[servicePath];
  t.after(() => { delete require.cache[servicePath]; });
  const { updateDraft } = require(servicePath);
  const pendingSave = updateDraft("syllabus", { contents: { chair: "Old Chair" } }, { userId: "teacher" });
  await resolving;
  row.status = "PENDING";
  row.standardsSnapshot = { revision: "submitted" };
  // Hold updatedAt fixed to prove the status condition alone prevents the write.
  resumeSave();
  await assert.rejects(pendingSave, error => error.status === 409 && /Refresh/.test(error.message));
  assert.equal(attemptedWrite.status, "DRAFT");
  assert.equal(attemptedWrite.archived, false);
  assert.equal(attemptedWrite.updatedAt.getTime(), row.updatedAt.getTime());
  assert.equal(row.status, "PENDING");
  assert.deepEqual(row.standardsSnapshot, { revision: "submitted" });
});

test("AI receives unsaved authored autofill and user cells with authoritative catalog fields and rejects stale revisions", async t => {
  const structure = {
    variables: [{ name: "chair", valueSource: "program", binding: "program_chair_name", semantic: { id: "11111111-1111-4111-8111-111111111111", role: "generic", confirmed: true } }],
    loops: [{ name: "outcomes", semantic: { id: "22222222-2222-4222-8222-222222222222", role: "program_outcomes", confirmed: true }, fields: [
      { name: "po", valueSource: "program", binding: "program_outcomes", semantic: { id: "33333333-3333-4333-8333-333333333333", role: "program_outcome", confirmed: true } },
      { name: "activity", valueSource: "user", semantic: { id: "44444444-4444-4444-8444-444444444444", role: "generic", confirmed: true } },
    ] }],
  };
  const context = {
    programId: "program", revision: "current", readiness: [], grading: {}, choiceCatalogs: [],
    outcomes: [{ id: "outcome", code: "PO4", text: "Apply computing methods", indicators: [{ id: "indicator", code: "PI4", text: "Select a method" }] }],
    signatories: { programChair: { name: "Current Chair", designation: "Program Chair" } },
  };
  const syllabus = {
    status: "DRAFT", archived: false, courseId: "course", programId: "program", templateId: "template",
    academicYear: "2026-2027", semester: "1st Semester", yearLevel: 1,
    updatedAt: new Date("2026-10-10T00:00:00Z"),
    template: { id: "template", structure, lockedFields: {} },
    courses: { title: "Computing", courseCode: "CS101", units: 3, classes: [] },
    contents: { chair: "Old Chair", outcomes: [{ po: "PO1: Apply computing methods", activity: "Stored old exercise" }] },
    standardsSnapshot: { selectedProgramOutcomeIds: ["outcome"], rowIdentities: { outcomes: ["outcome"] } },
    choiceSelections: {},
  };
  const originalFind = prisma.syllabus.findUnique;
  const originalPlacement = prisma.programCourse.findUnique;
  const originalQuery = prisma.$queryRaw;
  t.after(() => { prisma.syllabus.findUnique = originalFind; prisma.programCourse.findUnique = originalPlacement; prisma.$queryRaw = originalQuery; });
  prisma.syllabus.findUnique = async () => ({ ...syllabus, template: { ...syllabus.template } });
  prisma.$queryRaw = async () => [{ description: "Computing course description" }];
  prisma.programCourse.findUnique = async () => ({
    courseDescription: "Computing course description", instructors: [], program: { name: "Computer Science" },
  });
  t.mock.method(settings, "creationContext", async () => context);
  const ai = require("../src/modules/ai/ai.service");
  const jobs = require("../src/modules/ai/jobStore");
  let generated;
  t.mock.method(ai, "generateSyllabusSuggestion", async params => { generated = params; return {}; });
  t.mock.method(jobs, "createJob", params => ({ id: "job", params }));
  t.mock.method(jobs, "updateJob", () => {});
  t.mock.method(jobs, "addJobEvent", () => {});
  const controller = require("../src/modules/ai/ai.controller");
  const incoming = { chair: "Forged Chair", outcomes: [{ po: "Forged PO", activity: "New unsaved exercise" }] };
  const req = { body: { syllabusId: "syllabus", currentContents: incoming, standardsRevision: "current", baseUpdatedAt: "2000-01-01T00:00:00.000Z" }, user: { id: "teacher", role: "INSTRUCTOR" } };
  const res = { status() { return this; }, json() {} };
  t.mock.method(console, "error", () => {});

  // A submitted baseline that no longer matches the stored row is a race, not an
  // advisory echo: the request is refused before any job is created.
  let raced;
  await controller.generateSyllabusSuggestion(req, res, (error) => { raced = error; });
  assert.equal(raced.status, 409);
  assert.match(raced.message, /changed since this request was prepared/);
  assert.equal(generated, undefined, "a raced baseline must not start generation");

  let malformed;
  await controller.generateSyllabusSuggestion(
    { ...req, body: { ...req.body, baseUpdatedAt: "last Tuesday" } },
    res,
    (error) => { malformed = error; },
  );
  assert.equal(malformed.status, 400);

  // A matching baseline is accepted, and the canonical row version — not the
  // client string — is what the proposal gets pinned to.
  await controller.generateSyllabusSuggestion(
    { ...req, body: { ...req.body, baseUpdatedAt: "2026-10-10T00:00:00Z" } },
    res,
    (error) => { throw error; },
  );
  assert.equal(generated.baseUpdatedAt, "2026-10-10T00:00:00.000Z");
  assert.equal(generated.currentContents.chair, "Current Chair");
  assert.equal(generated.currentContents.outcomes[0].po, "<p><strong>PO1:</strong> Apply computing methods</p>");
  assert.equal(generated.currentContents.outcomes[0].activity, "New unsaved exercise");
  assert.equal(incoming.chair, "Forged Chair");

  // The worker reloads context after enqueueing; that reload keeps user-authored
  // cells but restores catalog-owned values.
  const { loadGenerationContext } = require("../src/modules/ai/generation/generation-context-gate");
  const worker = await loadGenerationContext(generated);
  assert.equal(worker.context.contents.outcomes[0].activity, "New unsaved exercise");
  assert.equal(worker.context.contents.chair, "Current Chair");
  await assert.rejects(loadGenerationContext({ ...generated, standardsRevision: "stale" }), error => error.status === 409);

  generated = null;
  let rejected;
  await controller.generateSyllabusSuggestion({ ...req, body: { ...req.body, standardsRevision: "stale" } }, res, error => { rejected = error; });
  assert.equal(rejected.status, 409);
  assert.equal(generated, null, "stale input must not start AI generation");
});
