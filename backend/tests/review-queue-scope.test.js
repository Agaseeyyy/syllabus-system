"use strict";

// Regression tests for the review queue's program-scope handling.
// Run: node --test tests/
//
// Scope for PC and dean staff comes from the admin-assigned `User.programId`,
// so the stub serves prisma.user.findUnique({ where: { id }, select: {
// programId } }). An unassigned reviewer sees NOTHING (strict scope), not
// everything.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const scopePath = path.resolve(
  __dirname,
  "..",
  "src",
  "shared",
  "lib",
  "program-scope.js",
);
const queuePath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "syllabus",
  "services",
  "review-queue.service.js",
);

// --- in-memory prisma stub -------------------------------------------------

const BSIT = "Bachelor of Science in Information Technology";
const BSCS = "Bachelor of Science in Computer Science";

function makeStub() {
  // syllabus rows keyed by id
  const syllabi = new Map();
  const programNames = new Map([
    ["BSIT", BSIT],
    ["BSCS", BSCS],
  ]);
  const programIdsByProgramName = new Map([
    [BSIT, "BSIT"],
    [BSCS, "BSCS"],
  ]);
  // userId -> programId, mirroring the scalar `User.programId` column.
  const userPrograms = new Map();

  const prisma = {
    user: {
      // Serves the scope-derivation query (where: { id }, select programId).
      findUnique: async (args) => {
        const id = args.where?.id;
        return { programId: userPrograms.get(id) ?? null };
      },
    },
    program: {
      // Serves the allowed-program-count/name lookup (where: { id: { in } }).
      findMany: async (args) => {
        const where = args.where ?? {};
        if (where.id?.in) {
          return where.id.in
            .map((id) => programNames.get(id))
            .filter(Boolean)
            .map((name) => ({ name }))
            .sort((a, b) => a.name.localeCompare(b.name));
        }
        return [];
      },
    },
    syllabus: {
      findMany: async (args) => {
        const rows = [...syllabi.values()].filter((row) => matches(row, args.where));
        const { skip = 0, take = rows.length } = args;
        return rows.slice(skip, skip + take);
      },
      count: async (args) => [...syllabi.values()].filter((row) => matches(row, args.where)).length,
      groupBy: async (args) => {
        const rows = [...syllabi.values()].filter((row) =>
          matches(row, args.where?.where ?? args.where),
        );
        const byStatus = new Map();
        for (const row of rows) {
          byStatus.set(row.status, (byStatus.get(row.status) ?? 0) + 1);
        }
        return [...byStatus.entries()].map(([status, _count]) => ({
          status,
          _count: { _all: _count },
        }));
      },
      findFirst: async (args) => {
        const rows = [...syllabi.values()].filter((row) => matches(row, args.where));
        return rows[0] ?? null;
      },
    },
  };

  // Minimal AND/OR/field matcher for the where shapes this service builds.
  function matches(row, where) {
    if (!where) return true;
    if (Array.isArray(where.AND)) return where.AND.every((clause) => matches(row, clause));
    if (Array.isArray(where.OR)) return where.OR.some((clause) => matches(row, clause));

    for (const [key, value] of Object.entries(where)) {
      if (key === "AND" || key === "OR") continue;
      if (key === "program") {
        const programName = value?.name;
        if (programName && row.programName !== programName) return false;
        continue;
      }
      if (key === "programId") {
        const inIds = value?.in;
        if (inIds && !inIds.includes(row.programId)) return false;
        if (typeof value === "string" && row.programId !== value) return false;
        continue;
      }
      if (key === "status") {
        if (value?.in && !value.in.includes(row.status)) return false;
        if (typeof value === "string" && row.status !== value) return false;
        continue;
      }
      if (key === "archived") {
        if (value === true && row.archived !== true) return false;
        continue;
      }
      if (key === "id") {
        // A literal id (the strict empty scope emits { id: "0" }) matches
        // nothing; an object form is { id: { not } }.
        if (typeof value === "string") return false;
        if (value?.not && row.id === value.not) return false;
        continue;
      }
    }
    return true;
  }

  return {
    prisma,
    syllabi,
    programNames,
    programIdsByProgramName,
    assignChair({ userId, programId }) {
      userPrograms.set(userId, programId);
    },
    addSyllabus({ id, status = "PENDING", programId, programName, archived = false }) {
      this.syllabi.set(id, {
        id,
        status,
        programId,
        programName: programName ?? programNames.get(programId) ?? "",
        program: { name: programName ?? programNames.get(programId) ?? "" },
        archived,
        updatedAt: new Date("2026-01-01T00:00:00Z"),
        courses: { courseCode: "CS 101", title: "Test Course" },
        instructors: [{ name: "Test Faculty", image: null }],
      });
    },
  };
}

function withStub(stub, fn) {
  const original = dbModule.prisma;
  dbModule.prisma = stub.prisma;
  return Promise.resolve(fn()).finally(() => {
    dbModule.prisma = original;
  });
}

function freshScope() {
  delete require.cache[require.resolve(scopePath)];
  return require(scopePath);
}

function freshQueue() {
  delete require.cache[require.resolve(scopePath)];
  delete require.cache[require.resolve(queuePath)];
  return require(queuePath);
}

test("queue: scoped PC (chair of BSIT) only sees rows from their own program", async () => {
  const stub = makeStub();
  stub.assignChair({ userId: "pc", programId: "BSIT" });
  stub.addSyllabus({ id: "s1", status: "PENDING", programId: "BSIT" });
  stub.addSyllabus({ id: "s2", status: "PENDING", programId: "BSCS" });

  await withStub(stub, async () => {
    const { getReviewQueue } = freshQueue();
    const result = await getReviewQueue({ status: "all", actor: { id: "pc", role: "PC" } });

    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].program, BSIT);
    assert.equal(result.scope.type, "programs");
    assert.deepEqual(result.scope.programNames, [BSIT]);
  });
});

test("queue: out-of-scope ?program= is dropped, scope still applies", async () => {
  const stub = makeStub();
  stub.assignChair({ userId: "pc", programId: "BSIT" });
  stub.addSyllabus({ id: "s1", status: "PENDING", programId: "BSIT" });
  stub.addSyllabus({ id: "s2", status: "PENDING", programId: "BSCS" });

  await withStub(stub, async () => {
    const { getReviewQueue } = freshQueue();
    const result = await getReviewQueue({
      status: "all",
      actor: { id: "pc", role: "PC" },
      program: BSCS, // not one of the viewer's programs
    });

    // The filter is ignored (not applied), so scope alone decides the rows.
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].program, BSIT);
  });
});

test("queue: in-scope ?program= filters within the scope", async () => {
  const stub = makeStub();
  stub.assignChair({ userId: "pc", programId: "BSIT" });
  stub.addSyllabus({ id: "s1", status: "PENDING", programId: "BSIT" });
  stub.addSyllabus({ id: "s2", status: "APPROVED", programId: "BSIT" });

  await withStub(stub, async () => {
    const { getReviewQueue } = freshQueue();
    const result = await getReviewQueue({
      status: "all",
      actor: { id: "pc", role: "PC" },
      program: BSIT,
    });

    assert.equal(result.items.length, 2);
    assert.ok(result.items.every((item) => item.program === BSIT));
  });
});

test("queue: unassigned PC (no User.programId) sees NOTHING", async () => {
  const stub = makeStub(); // no chair assignments at all
  stub.addSyllabus({ id: "s1", status: "PENDING", programId: "BSIT" });
  stub.addSyllabus({ id: "s2", status: "PENDING", programId: "BSCS" });

  await withStub(stub, async () => {
    const { getReviewQueue } = freshQueue();
    const result = await getReviewQueue({ status: "all", actor: { id: "pc", role: "PC" } });

    // Strict: an unassigned chair gets an empty programs scope, so no rows.
    assert.equal(result.items.length, 0);
    assert.equal(result.total, 0);
    assert.equal(result.scope.type, "programs");
    assert.equal(result.scope.unscoped, true);
    assert.deepEqual(result.scope.programNames, []);
  });
});

test("queue scope: unassigned PC derives a strict empty scope", async () => {
  const stub = makeStub(); // no chair assignments at all

  await withStub(stub, async () => {
    const { getUserProgramScope, syllabusProgramScopeFilter } = freshScope();
    const scope = await getUserProgramScope({ id: "pc", role: "PC" });

    assert.equal(scope.type, "programs");
    assert.equal(scope.unscoped, true);
    assert.equal(scope.programIds.size, 0);
    // The empty programs scope still yields a filter that matches nothing;
    // it is never treated as an unbounded "see everything" fallback.
    assert.deepEqual(syllabusProgramScopeFilter(scope), { programId: "0" });
  });
});
