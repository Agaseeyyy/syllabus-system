"use strict";

// Term-change auto-archive scope tests.
// Run: node --test tests/term-archive-scope.test.js
//
// updateWithTermArchive must archive exactly the old term on a term change:
// a year change covers all old-year semesters, a semester change stays
// scoped to the old year and semester. The archive query is owned by the
// repository module; the settings service composes it in one transaction.
//
// The stub serves prisma.systemSettings / prisma.syllabus / $transaction and
// records the where clauses each write receives.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));

const settingsServicePath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "settings",
  "settings.service.js",
);
const repositoryServicePath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "repository",
  "repository.service.js",
);
const repositoryIndexPath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "repository",
  "index.js",
);

const NOT_ARCHIVED_OR = [{ archived: null }, { archived: false }];

function makeStub({ previousYear, previousSemester }) {
  const calls = { updateMany: [], upsert: [], count: [] };

  const prisma = {
    $transaction: async (fn) => fn(prisma),
    systemSettings: {
      findUnique: async () => ({
        id: "default",
        academicYear: previousYear,
        semester: previousSemester,
        termWeeks: 18,
      }),
      upsert: async ({ update, create }) => {
        calls.upsert.push(update);
        return { id: "default", academicYear: "", semester: "1st Semester", termWeeks: 18, ...create, ...update };
      },
    },
    syllabus: {
      updateMany: async ({ where, data }) => {
        calls.updateMany.push({ where, data });
        return { count: 3 };
      },
      count: async ({ where }) => {
        calls.count.push(where);
        return 5;
      },
    },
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

function freshSettingsService() {
  delete require.cache[require.resolve(settingsServicePath)];
  delete require.cache[require.resolve(repositoryIndexPath)];
  delete require.cache[require.resolve(repositoryServicePath)];
  return require(settingsServicePath);
}

function freshRepositoryService() {
  delete require.cache[require.resolve(repositoryServicePath)];
  return require(repositoryServicePath);
}

// --- updateWithTermArchive ---------------------------------------------------

test("year change archives every unarchived syllabus of the old academic year", async () => {
  const stub = makeStub({ previousYear: "2025-2026", previousSemester: "1st Semester" });

  await withStub(stub, async () => {
    const { updateWithTermArchive } = freshSettingsService();
    const result = await updateWithTermArchive({
      academicYear: "2026-2027",
      semester: "1st Semester",
      termWeeks: 18,
    });

    assert.equal(result.archivedCount, 3);
    assert.equal(result.termChanged, true);
    assert.equal(stub.calls.updateMany.length, 1);
    assert.deepEqual(stub.calls.updateMany[0].where, {
      academicYear: "2025-2026",
      OR: NOT_ARCHIVED_OR,
    });
    assert.deepEqual(stub.calls.updateMany[0].data, { archived: true });
    assert.equal(stub.calls.upsert.length, 1, "settings row still updates");
  });
});

test("semester change stays scoped to the old year and old semester", async () => {
  const stub = makeStub({ previousYear: "2025-2026", previousSemester: "1st Semester" });

  await withStub(stub, async () => {
    const { updateWithTermArchive } = freshSettingsService();
    const result = await updateWithTermArchive({
      academicYear: "2025-2026",
      semester: "2nd Semester",
      termWeeks: 18,
    });

    assert.equal(result.archivedCount, 3);
    assert.equal(stub.calls.updateMany.length, 1);
    assert.deepEqual(stub.calls.updateMany[0].where, {
      academicYear: "2025-2026",
      semester: "1st Semester",
      OR: NOT_ARCHIVED_OR,
    });
  });
});

test("archiveOldTerm=false saves the new term without archiving", async () => {
  const stub = makeStub({ previousYear: "2025-2026", previousSemester: "1st Semester" });

  await withStub(stub, async () => {
    const { updateWithTermArchive } = freshSettingsService();
    const result = await updateWithTermArchive({
      academicYear: "2026-2027",
      semester: "1st Semester",
      termWeeks: 18,
      archiveOldTerm: false,
    });

    assert.equal(result.archivedCount, 0);
    assert.equal(stub.calls.updateMany.length, 0);
    assert.equal(stub.calls.upsert.length, 1);
  });
});

test("term-weeks-only change archives nothing", async () => {
  const stub = makeStub({ previousYear: "2025-2026", previousSemester: "1st Semester" });

  await withStub(stub, async () => {
    const { updateWithTermArchive } = freshSettingsService();
    const result = await updateWithTermArchive({
      academicYear: "2025-2026",
      semester: "1st Semester",
      termWeeks: 19,
    });

    assert.equal(result.termChanged, false);
    assert.equal(result.archivedCount, 0);
    assert.equal(stub.calls.updateMany.length, 0);
  });
});

test("first-time configuration (empty old year) archives nothing", async () => {
  const stub = makeStub({ previousYear: "", previousSemester: "1st Semester" });

  await withStub(stub, async () => {
    const { updateWithTermArchive } = freshSettingsService();
    const result = await updateWithTermArchive({
      academicYear: "2026-2027",
      semester: "1st Semester",
      termWeeks: 18,
    });

    assert.equal(result.termChanged, true);
    assert.equal(result.archivedCount, 0);
    assert.equal(stub.calls.updateMany.length, 0);
  });
});

// --- countTermSyllabi (preview endpoint) -------------------------------------

test("countTermSyllabi: scoped to old year and semester", async () => {
  const stub = makeStub({ previousYear: "2025-2026", previousSemester: "1st Semester" });

  await withStub(stub, async () => {
    const { countTermSyllabi } = freshRepositoryService();
    const count = await countTermSyllabi({ academicYear: "2025-2026", semester: "1st Semester" });

    assert.equal(count, 5);
    assert.deepEqual(stub.calls.count[0], {
      academicYear: "2025-2026",
      semester: "1st Semester",
      OR: NOT_ARCHIVED_OR,
    });
  });
});

test("countTermSyllabi: empty academic year returns 0 without querying", async () => {
  const stub = makeStub({ previousYear: "", previousSemester: "1st Semester" });

  await withStub(stub, async () => {
    const { countTermSyllabi } = freshRepositoryService();
    const count = await countTermSyllabi({ academicYear: "" });

    assert.equal(count, 0);
    assert.equal(stub.calls.count.length, 0);
  });
});
