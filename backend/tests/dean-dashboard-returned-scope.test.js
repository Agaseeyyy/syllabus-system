"use strict";

// Regression test for the dean-staff dashboard's "Returned This Week" tile.
// Run: node --test tests/
//
// Every metric in deanStaffDashboard must respect the viewer's program scope,
// but returnedThisWeek is derived from the activity-log table, so the scope
// and the archived rule have to be reached through each log's syllabus
// relation. Before the fix the groupBy had no scope at all, so a Program
// Chair's tile counted rejections from every program (and archived rows too).

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const BSIT = "Bachelor of Science in Information Technology";
const BSCS = "Bachelor of Science in Computer Science";

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const scopePath = path.resolve(__dirname, "..", "src", "shared", "lib", "program-scope.js");
const dashPath = path.resolve(__dirname, "..", "src", "modules", "dashboard", "dashboard.service.js");

// Minimal AND/OR/field matcher for the syllabus relation this metric builds:
// { archived } null/false rules, { programId: { in } }, and a
// literal scalar (the strict empty scope emits { programId: "0" }, which
// matches nothing).
function syllabusMatches(syl, where) {
  if (!where) return true;
  if (Array.isArray(where.AND)) return where.AND.every((c) => syllabusMatches(syl, c));
  if (Array.isArray(where.OR)) return where.OR.some((c) => syllabusMatches(syl, c));

  for (const [key, value] of Object.entries(where)) {
    if (key === "AND" || key === "OR") continue;
    if (key === "archived") {
      if (value === null) {
        if (syl.archived !== null && syl.archived !== undefined) return false;
      } else if (syl.archived !== value) return false;
      continue;
    }
    if (key === "programId") {
      const inIds = value?.in;
      if (inIds && !inIds.includes(syl.programId)) return false;
      if (typeof value === "string" && syl.programId !== value) return false;
      continue;
    }
    if (key === "id") {
      if (typeof value === "string" && syl.id !== value) return false;
      continue;
    }
  }
  return true;
}

function makeStub() {
  const syllabi = new Map(); // id -> { id, programId, programName, archived }
  const logs = []; // { syllabusId, action, createdAt }
  const programNames = new Map([[BSIT, "BSIT"], [BSCS, "BSCS"]]);
  const userPrograms = new Map();

  const prisma = {
    user: {
      findUnique: async (args) => ({ programId: userPrograms.get(args?.where?.id) ?? null }),
    },
    program: {
      findMany: async (args) => {
        const inIds = args?.where?.id?.in;
        if (!inIds) return [];
        return [...programNames.entries()]
          .filter(([_, id]) => inIds.includes(id))
          .map(([name]) => ({ name }));
      },
    },
    // The other metrics are not under test; keep them inert.
    syllabus: {
      count: async () => 0,
      findMany: async () => [],
    },
    activityLogs: {
      groupBy: async (args) => {
        const where = args.where ?? {};
        const seen = new Set();
        for (const log of logs) {
          if (where.action && log.action !== where.action) continue;
          if (where.createdAt?.gte && !(new Date(log.createdAt) >= where.createdAt.gte)) continue;
          const syl = syllabi.get(log.syllabusId);
          if (!syl) continue;
          if (where.syllabus && !syllabusMatches(syl, where.syllabus)) continue;
          seen.add(log.syllabusId);
        }
        return [...seen].map((id) => ({ syllabusId: id, _count: { _all: 1 } }));
      },
    },
  };

  return {
    prisma,
    assignProgram(userId, programName) {
      userPrograms.set(userId, programNames.get(programName));
    },
    addSyllabus(id, programName, archived = false) {
      syllabi.set(id, { id, programId: programNames.get(programName), programName, archived });
    },
    addRejected(id) {
      logs.push({ syllabusId: id, action: "REJECTED", createdAt: new Date() });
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

function freshDashboard() {
  delete require.cache[require.resolve(scopePath)];
  delete require.cache[require.resolve(dashPath)];
  return require(dashPath);
}

function seedScenarios() {
  const stub = makeStub();
  stub.assignProgram("pc", BSIT);
  stub.addSyllabus("s_bs", BSIT);
  stub.addSyllabus("s_cs", BSCS);
  stub.addSyllabus("s_arch", BSIT, true); // archived, in PC's own program
  stub.addRejected("s_bs"); // own program
  stub.addRejected("s_cs"); // another program
  stub.addRejected("s_arch"); // archived -> never counts
  return stub;
}

test("returnedThisWeek: scoped PC counts only its own program's rejections", async () => {
  const stub = seedScenarios();
  await withStub(stub, async () => {
    const { deanStaffDashboard } = freshDashboard();
    const result = await deanStaffDashboard({ id: "pc", role: "PC" });
    // s_cs is out of scope and s_arch is archived; only s_bs counts.
    assert.equal(result.counts.returnedThisWeek, 1);
    assert.deepEqual(result.scope.programNames, [BSIT]);
  });
});

test("returnedThisWeek: unscoped staff counts every program but skips archived", async () => {
  const stub = seedScenarios();
  await withStub(stub, async () => {
    const { deanStaffDashboard } = freshDashboard();
    const result = await deanStaffDashboard({ id: "staff", role: "STAFF" });
    // Both active programs count; the archived row never does.
    assert.equal(result.counts.returnedThisWeek, 2);
    assert.equal(result.scope.type, "all");
  });
});

test("returnedThisWeek: unassigned PC gets the strict empty scope, counts nothing", async () => {
  const stub = makeStub(); // no program assigned to "lonely"
  stub.addSyllabus("s_bs", BSIT);
  stub.addRejected("s_bs");
  await withStub(stub, async () => {
    const { deanStaffDashboard } = freshDashboard();
    const result = await deanStaffDashboard({ id: "lonely", role: "PC" });
    assert.equal(result.counts.returnedThisWeek, 0);
    assert.equal(result.scope.unscoped, true);
  });
});
