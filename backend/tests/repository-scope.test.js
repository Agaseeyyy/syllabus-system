"use strict";

// Repository cross-program visibility tests.
// Run: node --test tests/
//
// The repository is intentionally unscoped: every INSTRUCTOR, PC and dean
// staff can browse archived syllabi from ALL programs. This is deliberately
// separate from the review queue and the approve action, which keep their
// strict per-program scope.
//
// The stub serves prisma.syllabus.findMany / count / program.findMany /
// user.findMany so the facets and list paths can be inspected without a
// database. `findMany` and `count` record the `where` they were called with.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const repoPath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "repository",
  "repository.service.js",
);

// --- in-memory prisma stub -------------------------------------------------

const BSIT = "program-bsit";
const BSCS = "program-bscs";

function makeStub() {
  const calls = { syllabusWhere: [], programWhere: [], userWhere: [] };

  const prisma = {
    syllabus: {
      findMany: async (args) => {
        calls.syllabusWhere.push(args.where);
        return [];
      },
      count: async (args) => {
        calls.syllabusWhere.push(args.where);
        return 0;
      },
    },
    program: {
      findMany: async (args) => {
        calls.programWhere.push(args.where);
        return [];
      },
    },
    user: {
      findMany: async (args) => {
        calls.userWhere.push(args.where);
        return [];
      },
      // Scope derivation query (unused by the repository, but harmless).
      findUnique: async () => ({ programId: null }),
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

function freshRepo() {
  delete require.cache[require.resolve(repoPath)];
  return require(repoPath);
}

const actor = { id: "pc", role: "PC" };

// --- repository: no program restriction --------------------------------------

test("repository list: an unassigned PC sees archived syllabi from ALL programs", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { listRepository } = freshRepo();
    await listRepository({ page: 1, limit: 12, actor });

    const whereClauses = stub.calls.syllabusWhere;
    assert.ok(whereClauses.length > 0, "repository list must query the db");

    for (const where of whereClauses) {
      assert.equal(where.archived, true, "repository only lists archived rows");

      // No program restriction anywhere in the where clause.
      const json = JSON.stringify(where);
      assert.ok(
        !json.includes("programId"),
        `repository list must NOT filter by programId, got: ${json}`,
      );
    }
  });
});

test("repository list: an assigned PC still sees all programs (not just its own)", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { listRepository } = freshRepo();
    // PC assigned BSIT must still see BSCS rows.
    await listRepository({
      page: 1,
      limit: 12,
      actor: { id: "pc-bsit", role: "PC", programId: BSIT },
    });

    for (const where of stub.calls.syllabusWhere) {
      const json = JSON.stringify(where);
      assert.ok(!json.includes(BSIT), "repository list must not pin the reviewer's program");
      assert.ok(!json.includes(BSCS), "repository list must not pin any program");
    }
  });
});

test("repository facets: program facet is NOT restricted to the reviewer's program", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { getRepositoryFacets } = freshRepo();
    await getRepositoryFacets({ id: "pc-bsit", role: "PC", programId: BSIT });

    assert.ok(stub.calls.programWhere.length === 1, "facets query programs once");

    const where = stub.calls.programWhere[0];
    const json = JSON.stringify(where);
    assert.ok(!json.includes("id"), `program facet must not filter by program id, got: ${json}`);
    assert.ok(
      !json.includes(BSIT),
      `program facet must not be scoped to the reviewer's program, got: ${json}`,
    );
  });
});

test("repository facets: instructor facet is not program-restricted", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { getRepositoryFacets } = freshRepo();
    await getRepositoryFacets(actor);

    assert.ok(stub.calls.userWhere.length === 1, "facets query users once");

    const where = stub.calls.userWhere[0];
    const json = JSON.stringify(where);
    assert.ok(
      !json.includes("curriculumCourseAssignments"),
      `instructor facet must not be program-scoped, got: ${json}`,
    );
  });
});

test("repository facets: year facet queries archived rows only, unscoped", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { getRepositoryFacets } = freshRepo();
    await getRepositoryFacets(actor);

    const yearWhere = stub.calls.syllabusWhere[0];
    assert.deepEqual(yearWhere, { archived: true });
  });
});

test("repository list keeps working with no actor (public-ish) and stays archived-only", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { listRepository } = freshRepo();
    const res = await listRepository({ page: 1, limit: 12 });

    assert.equal(res.total, 0);
    for (const where of stub.calls.syllabusWhere) {
      assert.equal(where.archived, true);
    }
  });
});

// --- explicit non-regression: the queue is a different, strict scope ---------

test("repository does not touch the review queue's strict scope filter", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const scopePath = path.resolve(
      __dirname,
      "..",
      "src",
      "modules",
      "syllabus",
      "services",
      "program-scope.service.js",
    );
    delete require.cache[require.resolve(scopePath)];
    const { getUserProgramScope, syllabusProgramScopeFilter } = require(scopePath);

    // The queue still derives a strict empty scope for an unassigned PC.
    const scope = await getUserProgramScope({ id: "pc-unassigned", role: "PC" });
    assert.equal(scope.type, "programs");
    assert.equal(scope.programIds.size, 0);
    assert.deepEqual(syllabusProgramScopeFilter(scope), { id: "0" });
  });
});
