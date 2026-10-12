"use strict";

// Feature A: the semester syllabus deadline. SystemSettings.syllabusDeadlineAt
// (null = window open) gates draft creation, repository duplication, and
// submission for review; ADMIN bypasses the window. The deadline is written
// through settings.buildData, which accepts an ISO string or an explicit null
// and rejects anything unparseable. Run: node --test tests/syllabus-deadline.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const { ROLES } = require(path.resolve(__dirname, "..", "src", "shared", "constants", "roles"));

const SETTINGS_SERVICE = ["src", "modules", "settings", "settings.service.js"];
const SYLLABUS_SERVICE = ["src", "modules", "syllabus", "syllabus.service.js"];
const APPROVAL_SERVICE = ["src", "modules", "syllabus", "services", "approval.service.js"];

// Modules destructure `prisma` at require time and settings/index.js copies
// function references, so every fresh() also clears the whole chain that can
// hold a stale binding.
const FRESH_CACHE = [
  ["src", "modules", "settings", "index.js"],
  SETTINGS_SERVICE,
  SYLLABUS_SERVICE,
  APPROVAL_SERVICE,
  ["src", "shared", "lib", "program-scope.js"],
  ["src", "modules", "syllabus", "services", "standards.service.js"],
];

function makeStub({ settings = null, userRole = null, syllabusCreatorId = INSTRUCTOR.id } = {}) {
  const calls = { updates: [], submits: [] };
  const prisma = {
    systemSettings: {
      findUnique: async () => settings,
      create: async (args) => ({ id: "default", ...args.data }),
      upsert: async (args) => {
        calls.updates.push(args);
        return { id: "default", ...args.update };
      },
    },
    user: {
      findUnique: async () => (userRole ? { role: userRole } : null),
    },
    syllabus: {
      findUnique: async ({ where }) => ({ id: where.id, status: "DRAFT", creatorId: syllabusCreatorId, template: { structure: { variables: [], loops: [] } } }),
      update: async (args) => {
        calls.submits.push(args);
        return { id: args.where.id, status: args.data.status };
      },
    },
    activityLogs: {
      create: async () => ({ id: "log-1" }),
    },
    $transaction: async (ops) => typeof ops === "function" ? ops(prisma) : Promise.all(ops),
  };
  return { prisma, calls };
}

function withStub(stub, fn) {
  const original = dbModule.prisma;
  dbModule.prisma = stub.prisma;
  return Promise.resolve(fn()).finally(() => {
    dbModule.prisma = original;
  });
}

function fresh(relativeParts) {
  for (const parts of FRESH_CACHE) {
    delete require.cache[require.resolve(path.resolve(__dirname, "..", ...parts))];
  }
  const target = path.resolve(__dirname, "..", ...relativeParts);
  delete require.cache[require.resolve(target)];
  return require(target);
}

function rowWithDeadline(deadline) {
  return {
    id: "default",
    academicYear: "2026-2027",
    semester: "1st Semester",
    termWeeks: 18,
    syllabusDeadlineAt: deadline,
  };
}

const PAST = new Date(Date.now() - 86_400_000);
const FUTURE = new Date(Date.now() + 86_400_000);

const INSTRUCTOR = { id: "teacher-1", role: ROLES.INSTRUCTOR };
const ADMIN_ACTOR = { id: "admin-1", role: ROLES.ADMIN };

async function captureError(fn) {
  try {
    await fn();
  } catch (err) {
    return err;
  }
  return null;
}

// All three entry points run the window guard before their own validation, so
// "allowed" is proven by reaching the next stage: createDraft fails on schema
// validation, createDraftFromRepository on the missing source id, and
// submitForReview completes against the stub.
async function runAllEntryPoints(syllabusService, approvalService, actor) {
  const draftErr = await captureError(() =>
    syllabusService.createDraft({ garbage: true }, { creatorId: actor.id, actor }),
  );
  assert.ok(Array.isArray(draftErr?.issues), "a blocked draft reaches schema validation");

  const repoErr = await captureError(() =>
    syllabusService.createDraftFromRepository({}, { creatorId: actor.id, actor }),
  );
  assert.equal(repoErr?.status, 400);
  assert.equal(repoErr?.message, "sourceRepositoryId is required.");
}

async function runSubmit(approvalService, actorId) {
  return approvalService.submitForReview({ syllabusId: "syl-1", actorId });
}

// --- the window blocks -------------------------------------------------------

test("a passed deadline blocks createDraft with the closure message", async () => {
  const stub = makeStub({ settings: rowWithDeadline(PAST) });
  await withStub(stub, async () => {
    const service = fresh(SYLLABUS_SERVICE);
    const err = await captureError(() =>
      service.createDraft({ garbage: true }, { creatorId: INSTRUCTOR.id, actor: INSTRUCTOR }),
    );
    assert.equal(err?.status, 403);
    assert.match(err.message, /closed on/);
    assert.ok(err.message.includes("2026-2027 1st Semester"));
  });
});

test("a passed deadline blocks createDraftFromRepository", async () => {
  const stub = makeStub({ settings: rowWithDeadline(PAST) });
  await withStub(stub, async () => {
    const service = fresh(SYLLABUS_SERVICE);
    const err = await captureError(() =>
      service.createDraftFromRepository(
        { sourceRepositoryId: "repo-1" },
        { creatorId: INSTRUCTOR.id, actor: INSTRUCTOR },
      ),
    );
    assert.equal(err?.status, 403);
  });
});

test("a passed deadline blocks submitForReview for non-admins", async () => {
  const stub = makeStub({ settings: rowWithDeadline(PAST), userRole: ROLES.INSTRUCTOR });
  await withStub(stub, async () => {
    const service = fresh(APPROVAL_SERVICE);
    const err = await captureError(() => runSubmit(service, INSTRUCTOR.id));
    assert.equal(err?.status, 403);
    assert.equal(stub.calls.submits.length, 0, "the update never runs once closed");
  });
});

// --- the window allows -------------------------------------------------------

test("an unset deadline leaves the window open for every entry point", async () => {
  const stub = makeStub({ settings: rowWithDeadline(null), userRole: ROLES.INSTRUCTOR });
  await withStub(stub, async () => {
    const syllabusService = fresh(SYLLABUS_SERVICE);
    const approvalService = fresh(APPROVAL_SERVICE);
    await runAllEntryPoints(syllabusService, approvalService, INSTRUCTOR);
    const submitted = await runSubmit(approvalService, INSTRUCTOR.id);
    assert.equal(submitted.status, "PENDING");
  });
});

test("a future deadline leaves the window open for every entry point", async () => {
  const stub = makeStub({ settings: rowWithDeadline(FUTURE), userRole: ROLES.INSTRUCTOR });
  await withStub(stub, async () => {
    const syllabusService = fresh(SYLLABUS_SERVICE);
    const approvalService = fresh(APPROVAL_SERVICE);
    await runAllEntryPoints(syllabusService, approvalService, INSTRUCTOR);
    const submitted = await runSubmit(approvalService, INSTRUCTOR.id);
    assert.equal(submitted.status, "PENDING");
  });
});

test("owner admins bypass a passed deadline", async () => {
  const stub = makeStub({ settings: rowWithDeadline(PAST), userRole: ROLES.ADMIN, syllabusCreatorId: ADMIN_ACTOR.id });
  await withStub(stub, async () => {
    const syllabusService = fresh(SYLLABUS_SERVICE);
    const approvalService = fresh(APPROVAL_SERVICE);
    await runAllEntryPoints(syllabusService, approvalService, ADMIN_ACTOR);
    const submitted = await runSubmit(approvalService, ADMIN_ACTOR.id);
    assert.equal(submitted.status, "PENDING");
  });
});

// --- buildData deadline handling --------------------------------------------

test("settings updates accept an ISO deadline, an explicit null, and omit undefined", async () => {
  const stub = makeStub({ settings: rowWithDeadline(null) });
  await withStub(stub, async () => {
    const service = fresh(SETTINGS_SERVICE);

    await service.update({ syllabusDeadlineAt: "2026-12-01T23:59:00.000Z" });
    const saved = stub.calls.updates[0].update.syllabusDeadlineAt;
    assert.ok(saved instanceof Date);
    assert.equal(saved.getTime(), Date.parse("2026-12-01T23:59:00.000Z"));

    await service.update({ syllabusDeadlineAt: null });
    assert.equal(stub.calls.updates[1].update.syllabusDeadlineAt, null);

    await service.update({ academicYear: "2026-2027" });
    assert.equal("syllabusDeadlineAt" in stub.calls.updates[2].update, false);
  });
});

test("settings updates reject an unparseable deadline with 400", async () => {
  const stub = makeStub({ settings: rowWithDeadline(null) });
  await withStub(stub, async () => {
    const service = fresh(SETTINGS_SERVICE);
    const err = await captureError(() => service.update({ syllabusDeadlineAt: "soon-ish" }));
    assert.equal(err?.status, 400);
    assert.equal(err?.message, "syllabusDeadlineAt must be a valid date or null.");
    assert.equal(stub.calls.updates.length, 0);
  });
});
