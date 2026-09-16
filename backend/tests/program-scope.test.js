"use strict";

// Program-scope derivation tests with an in-memory prisma stub.
// Run: node --test tests/

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const scopePath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "syllabus",
  "services",
  "program-scope.service.js",
);

// --- in-memory prisma stub -------------------------------------------------

function makeStub() {
  // curriculumId -> programId (derived from the instructor relation below)
  const curriculumProgram = new Map();
  // userId -> Set<curriculumId>
  const instructorPlacements = new Map();

  const prisma = {
    curriculumCourse: {
      findMany: async (args) => {
        const userId = args.where.instructors.some.id;
        const curriculumIds = [...(instructorPlacements.get(userId) ?? [])];
        return curriculumIds.map((curriculumId) => ({
          curriculum: { programId: curriculumProgram.get(curriculumId) ?? null },
        }));
      },
    },
  };
  return { prisma, curriculumProgram, instructorPlacements };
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

function seedPlacement(stub, { userId, curriculumId, programId }) {
  if (!stub.instructorPlacements.has(userId)) {
    stub.instructorPlacements.set(userId, new Set());
  }
  stub.instructorPlacements.get(userId).add(curriculumId);
  stub.curriculumProgram.set(curriculumId, programId);
}

const BSIT = "program-bsit";
const BSCS = "program-bscs";
const BSIS = "program-bsis";

// --- ADMIN ------------------------------------------------------------------

test("ADMIN is never program-scoped", async () => {
  const stub = makeStub();
  seedPlacement(stub, { userId: "admin", curriculumId: "c1", programId: BSIT });

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "admin", role: "ADMIN" });

    assert.equal(scope.type, "all");
    assert.equal(scope.unscoped, false);
    assert.equal(scope.programIds.size, 0);
  });
});

// --- INSTRUCTOR -------------------------------------------------------------

test("INSTRUCTOR is never program-scoped (placement access already applies)", async () => {
  const stub = makeStub();
  seedPlacement(stub, { userId: "instr", curriculumId: "c1", programId: BSIT });

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "instr", role: "INSTRUCTOR" });

    assert.equal(scope.type, "all");
    assert.equal(scope.unscoped, false);
  });
});

// --- PC: single program -------------------------------------------------------

test("PC with placements in one program is scoped to that program", async () => {
  const stub = makeStub();
  seedPlacement(stub, { userId: "pc", curriculumId: "c1", programId: BSIT });
  seedPlacement(stub, { userId: "pc", curriculumId: "c2", programId: BSIT });

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "pc", role: "PC" });

    assert.equal(scope.type, "programs");
    assert.equal(scope.unscoped, false);
    assert.deepEqual([...scope.programIds], [BSIT]);
  });
});

// --- PC: multiple programs (union, order-independent) -------------------------

test("PC with placements across programs is scoped to the union", async () => {
  const stub = makeStub();
  seedPlacement(stub, { userId: "pc", curriculumId: "c1", programId: BSIT });
  seedPlacement(stub, { userId: "pc", curriculumId: "c2", programId: BSCS });
  seedPlacement(stub, { userId: "pc", curriculumId: "c3", programId: BSIS });

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "pc", role: "PC" });

    assert.equal(scope.type, "programs");
    assert.equal(scope.programIds.size, 3);
    assert.deepEqual([...scope.programIds].sort(), [BSIS, BSCS, BSIT].sort());
  });
});

// --- PC: no placements -> unscoped fallback to all ----------------------------

test("PC with no placements falls back to all programs and is flagged unscoped", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "pc", role: "PC" });

    assert.equal(scope.type, "all");
    assert.equal(scope.unscoped, true);
  });
});

// --- STAFF mirrors PC ---------------------------------------------------------

test("STAFF with placements is scoped like a PC", async () => {
  const stub = makeStub();
  seedPlacement(stub, { userId: "staff", curriculumId: "c1", programId: BSCS });

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "staff", role: "STAFF" });

    assert.equal(scope.type, "programs");
    assert.deepEqual([...scope.programIds], [BSCS]);
  });
});

test("STAFF with no placements falls back to all programs", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "staff", role: "STAFF" });

    assert.equal(scope.type, "all");
    assert.equal(scope.unscoped, true);
  });
});

// --- missing user ------------------------------------------------------------

test("null user degrades to all programs without an unscoped flag", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope(null);

    assert.equal(scope.type, "all");
    assert.equal(scope.unscoped, false);
  });
});

// --- filter helpers -----------------------------------------------------------

test("syllabusProgramScopeFilter builds a curriculum.programId filter", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { syllabusProgramScopeFilter } = freshScope();

    assert.deepEqual(
      syllabusProgramScopeFilter({ type: "programs", programIds: new Set([BSIT, BSCS]) }),
      { curriculum: { programId: { in: [BSIT, BSCS] } } },
    );
  });
});

test("syllabusProgramScopeFilter returns null for unbounded scopes", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { syllabusProgramScopeFilter } = freshScope();

    assert.equal(syllabusProgramScopeFilter({ type: "all", programIds: new Set() }), null);
    assert.equal(syllabusProgramScopeFilter({ type: "programs", programIds: new Set() }), null);
    assert.equal(syllabusProgramScopeFilter(null), null);
  });
});

test("programScopeFilter restricts a Program query by id", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { programScopeFilter } = freshScope();

    assert.deepEqual(
      programScopeFilter({ type: "programs", programIds: new Set([BSIT]) }),
      { id: { in: [BSIT] } },
    );
    assert.equal(programScopeFilter({ type: "all", programIds: new Set() }), null);
  });
});

// --- placements with no resolvable program are ignored ----------------------

test("placements lacking a programId do not leak into the scope", async () => {
  const stub = makeStub();
  stub.curriculumProgram.set("c-orphan", null);
  stub.instructorPlacements.set("pc", new Set(["c-orphan"]));

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "pc", role: "PC" });

    assert.equal(scope.type, "all");
    assert.equal(scope.unscoped, true);
  });
});
