"use strict";

// Program-scope derivation tests with an in-memory prisma stub.
// Run: node --test tests/
//
// Scope for PC and dean staff comes from the admin-assigned Program.chairId,
// so the stub serves prisma.program.findMany({ where: { chairId } }). An
// unassigned reviewer has a strict EMPTY programs scope and sees nothing.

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
  // chairId (user id) -> Set<programId>  (Program.chairId assignments)
  const chairAssignments = new Map();

  const prisma = {
    program: {
      // The scope service asks for every program whose chair is this user.
      findMany: async (args) => {
        const userId = args.where?.chairId;
        const ids = [...(chairAssignments.get(userId) ?? [])];
        return ids.map((id) => ({ id }));
      },
    },
  };
  return { prisma, chairAssignments };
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

function seedChair(stub, { userId, programId }) {
  if (!stub.chairAssignments.has(userId)) {
    stub.chairAssignments.set(userId, new Set());
  }
  stub.chairAssignments.get(userId).add(programId);
}

const BSIT = "program-bsit";
const BSCS = "program-bscs";
const BSIS = "program-bsis";

// --- ADMIN ------------------------------------------------------------------

test("ADMIN is never program-scoped", async () => {
  const stub = makeStub();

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

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "instr", role: "INSTRUCTOR" });

    assert.equal(scope.type, "all");
    assert.equal(scope.unscoped, false);
  });
});

// --- PC: single program -------------------------------------------------------

test("PC assigned one program is scoped to that program", async () => {
  const stub = makeStub();
  seedChair(stub, { userId: "pc", programId: BSIT });

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "pc", role: "PC" });

    assert.equal(scope.type, "programs");
    assert.equal(scope.unscoped, false);
    assert.deepEqual([...scope.programIds], [BSIT]);
  });
});

// --- PC: multiple programs (union, order-independent) -------------------------

test("PC assigned multiple programs is scoped to the union", async () => {
  const stub = makeStub();
  seedChair(stub, { userId: "pc", programId: BSIT });
  seedChair(stub, { userId: "pc", programId: BSCS });
  seedChair(stub, { userId: "pc", programId: BSIS });

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "pc", role: "PC" });

    assert.equal(scope.type, "programs");
    assert.equal(scope.programIds.size, 3);
    assert.deepEqual([...scope.programIds].sort(), [BSIS, BSCS, BSIT].sort());
  });
});

// --- PC: no chair assignment -> STRICT empty scope (sees nothing) -------------

test("PC with no chair assignment gets a strict empty scope, not everything", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { getUserProgramScope, syllabusProgramScopeFilter, programScopeFilter } = freshScope();
    const scope = await getUserProgramScope({ id: "pc", role: "PC" });

    // Strict: no assignment means no syllabi, not everything.
    assert.equal(scope.type, "programs");
    assert.equal(scope.unscoped, true);
    assert.equal(scope.programIds.size, 0);

    // The empty programs scope still yields a filter that matches nothing;
    // it is never promoted to an unbounded "see everything" fallback.
    assert.deepEqual(syllabusProgramScopeFilter(scope), { id: "0" });
    assert.deepEqual(programScopeFilter(scope), { id: "0" });
  });
});

// --- STAFF mirrors PC ---------------------------------------------------------

test("STAFF assigned a program is scoped like a PC", async () => {
  const stub = makeStub();
  seedChair(stub, { userId: "staff", programId: BSCS });

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope({ id: "staff", role: "STAFF" });

    assert.equal(scope.type, "programs");
    assert.deepEqual([...scope.programIds], [BSCS]);
  });
});

test("STAFF with no chair assignment gets a strict empty scope", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { getUserProgramScope, syllabusProgramScopeFilter } = freshScope();
    const scope = await getUserProgramScope({ id: "staff", role: "STAFF" });

    assert.equal(scope.type, "programs");
    assert.equal(scope.unscoped, true);
    assert.equal(scope.programIds.size, 0);
    assert.deepEqual(syllabusProgramScopeFilter(scope), { id: "0" });
  });
});

// --- missing user ------------------------------------------------------------

test("null user degrades to all programs and is flagged unscoped", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { getUserProgramScope } = freshScope();
    const scope = await getUserProgramScope(null);

    assert.equal(scope.type, "all");
    assert.equal(scope.unscoped, true);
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

test("syllabusProgramScopeFilter returns null only for unbounded scopes", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const { syllabusProgramScopeFilter } = freshScope();

    assert.equal(syllabusProgramScopeFilter({ type: "all", programIds: new Set() }), null);
    assert.equal(syllabusProgramScopeFilter(null), null);
    // An empty *programs* scope is NOT unbounded: it must match nothing.
    assert.deepEqual(
      syllabusProgramScopeFilter({ type: "programs", programIds: new Set() }),
      { id: "0" },
    );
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
    assert.deepEqual(programScopeFilter({ type: "programs", programIds: new Set() }), {
      id: "0",
    });
  });
});