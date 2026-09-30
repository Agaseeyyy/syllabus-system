"use strict";

// Regression tests for the syllabus scope: the "My Syllabi" list and the
// single-row view gate.
// Run: node --test tests/
//
// The syllabus list backs the My Syllabi page, whose purpose is the viewer's
// own syllabi: created by them, co-taught by them, or tied to one of their
// curriculum placements. A program chair or dean staff must NOT see the whole
// program there, even though their program is exactly what the review queue
// shows them; that queue is a separate endpoint with its own scope.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const servicePath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "syllabus",
  "syllabus.service.js",
);

// --- in-memory prisma stub ---------------------------------------------------

const BSIT = "BSIT";

function makeStub(chairProgramId = null) {
  const syllabi = new Map();
  // userId -> [{ courseId, curriculumId }] placements that user holds.
  const placements = new Map();

  const prisma = {
    curriculumCourse: {
      findMany: async (args) => placements.get(args.where?.instructors?.some?.id) ?? [],
    },
    // The one row getUserProgramScope reads for a Program Chair.
    user: {
      findUnique: async () => ({ programId: chairProgramId }),
    },
    syllabus: {
      findMany: async (args) => {
        const rows = [...syllabi.values()].filter((row) => matches(row, args.where));
        if (args.orderBy) rows.sort((a, b) => sortCompare(a, b, args.orderBy));
        const { skip = 0, take = rows.length } = args;
        return rows.slice(skip, Math.abs(take) || rows.length);
      },
    },
  };

  // Minimal matcher for the where shape listSyllabus builds: an AND of an
  // ownership OR-block, an archived OR-block, and optional equality filters.
  function matches(row, where) {
    if (!where) return true;
    if (Array.isArray(where.AND)) return where.AND.every((clause) => matches(row, clause));
    if (Array.isArray(where.OR)) return where.OR.some((clause) => matches(row, clause));

    for (const [key, value] of Object.entries(where)) {
      if (key === "AND" || key === "OR") continue;
      if (key === "creatorId") {
        if (row.creatorId !== value) return false;
        continue;
      }
      if (key === "instructors") {
        if (!row.instructorIds.includes(value.some.id)) return false;
        continue;
      }
      if (key === "archived") {
        const archived = row.archived ?? null;
        if (value === null) {
          if (archived !== null) return false;
        } else if (archived !== value) {
          return false;
        }
        continue;
      }
      if (row[key] !== value) return false;
    }
    return true;
  }

  function sortCompare(a, b, orderBy) {
    const key = Object.keys(orderBy)[0];
    const dir = orderBy[key] === "asc" ? 1 : -1;
    if (a[key] < b[key]) return -dir;
    if (a[key] > b[key]) return dir;
    return 0;
  }

  return { prisma, syllabi, placements };
}

function loadServiceWithStub(stub) {
  // The service destructures prisma at require time, so the stub has to be in
  // place before the module loads (and dropped from the cache afterwards).
  dbModule.prisma = stub.prisma;
  delete require.cache[require.resolve(servicePath)];
  try {
    return require(servicePath);
  } finally {
    delete require.cache[require.resolve(servicePath)];
  }
}

// --- fixtures ----------------------------------------------------------------

const PC = "pc-1";
const OTHER_INSTRUCTOR = "instr-2";

// A course row as the service's include shape returns it.
function course(id, code) {
  return { id, courseCode: code, title: `Title ${code}`, units: 3 };
}

function curriculum(id, programId) {
  return { id, name: `Curriculum ${id}`, program: { id: programId, name: programId } };
}

function seededStub(chairProgramId = null) {
  const stub = makeStub(chairProgramId);

  // A syllabus the PC created: theirs, so it stays on their page.
  stub.syllabi.set("own-created", {
    id: "own-created",
    status: "DRAFT",
    creatorId: PC,
    instructorIds: [PC],
    courseId: "course-1",
    curriculumId: "curr-1",
    academicYear: "2025-2026",
    archived: false,
    updatedAt: new Date(1),
    courses: course("course-1", "IT 101"),
    curriculum: curriculum("curr-1", BSIT),
    instructors: [{ id: PC, name: "PC One", image: null }],
  });

  // A syllabus the PC co-teaches: theirs too.
  stub.syllabi.set("co-assigned", {
    id: "co-assigned",
    status: "PENDING",
    creatorId: OTHER_INSTRUCTOR,
    instructorIds: [OTHER_INSTRUCTOR, PC],
    courseId: "course-2",
    curriculumId: "curr-1",
    academicYear: "2025-2026",
    archived: false,
    updatedAt: new Date(2),
    courses: course("course-2", "IT 102"),
    curriculum: curriculum("curr-1", BSIT),
    instructors: [
      { id: OTHER_INSTRUCTOR, name: "Other", image: null },
      { id: PC, name: "PC One", image: null },
    ],
  });

  // A syllabus in the PC's program that they have nothing to do with. This is
  // the row the review queue must show and My Syllabi must hide.
  stub.syllabi.set("program-only", {
    id: "program-only",
    status: "PENDING",
    creatorId: OTHER_INSTRUCTOR,
    instructorIds: [OTHER_INSTRUCTOR],
    courseId: "course-3",
    curriculumId: "curr-1",
    academicYear: "2025-2026",
    archived: false,
    updatedAt: new Date(3),
    courses: course("course-3", "IT 201"),
    curriculum: curriculum("curr-1", BSIT),
    instructors: [{ id: OTHER_INSTRUCTOR, name: "Other", image: null }],
  });

  // An archived row the PC created: excluded from the list either way, so it
  // must not leak in as a false positive or out as a false negative.
  stub.syllabi.set("own-archived", {
    id: "own-archived",
    status: "APPROVED",
    creatorId: PC,
    instructorIds: [PC],
    courseId: "course-4",
    curriculumId: "curr-1",
    academicYear: "2025-2026",
    archived: true,
    updatedAt: new Date(4),
    courses: course("course-4", "IT 202"),
    curriculum: curriculum("curr-1", BSIT),
    instructors: [{ id: PC, name: "PC One", image: null }],
  });

  // A syllabus visible only through a curriculum placement the viewer holds.
  stub.syllabi.set("placement-only", {
    id: "placement-only",
    status: "PENDING",
    creatorId: "someone-else",
    instructorIds: ["someone-else"],
    courseId: "course-5",
    curriculumId: "curr-2",
    academicYear: "2025-2026",
    archived: false,
    updatedAt: new Date(5),
    courses: course("course-5", "IT 301"),
    curriculum: curriculum("curr-2", BSIT),
    instructors: [{ id: "someone-else", name: "Someone", image: null }],
  });

  // The instructor holds the placement that grants "placement-only".
  stub.placements.set(OTHER_INSTRUCTOR, [{ courseId: "course-5", curriculumId: "curr-2" }]);

  return stub;
}

// --- tests -------------------------------------------------------------------

test("My Syllabi hides program rows the reviewer is not part of", async () => {
  const stub = seededStub();

  const { listSyllabus } = loadServiceWithStub(stub);
  const rows = await listSyllabus({ userId: PC, role: "PC" });

  const ids = rows.map((row) => row.id).sort();
  assert.deepEqual(ids, ["co-assigned", "own-created"]);
});

test("My Syllabi for a staff chair only lists rows they are part of", async () => {
  const stub = seededStub();

  const { listSyllabus } = loadServiceWithStub(stub);
  const rows = await listSyllabus({ userId: PC, role: "STAFF" });

  const ids = rows.map((row) => row.id).sort();
  assert.deepEqual(ids, ["co-assigned", "own-created"]);
});

test("an instructor sees only their own rows", async () => {
  const stub = seededStub();

  const { listSyllabus } = loadServiceWithStub(stub);
  const rows = await listSyllabus({ userId: OTHER_INSTRUCTOR, role: "INSTRUCTOR" });

  const ids = rows.map((row) => row.id).sort();
  assert.deepEqual(ids, ["co-assigned", "placement-only", "program-only"]);
});

test("the list stays viewer-owned for an admin: My Syllabi is role-agnostic", async () => {
  const stub = seededStub();

  const { listSyllabus } = loadServiceWithStub(stub);
  const rows = await listSyllabus({ userId: "admin-1", role: "ADMIN" });

  // "My Syllabi" always shows only rows the viewer created, co-teaches, or
  // holds a placement on — program-wide oversight lives in the review queue,
  // so even an admin with no own rows gets an empty list.
  assert.deepEqual(rows.map((row) => row.id), []);
});

// --- row view scope ----------------------------------------------------------

// canViewSyllabus gates the single-syllabus read behind the print queue, the
// draft write and approval. Dean staff review every program, so the empty
// program assignment that makes an unassigned chair useless must not lock a
// staff account out of the same row.
function viewableSyllabus(programId) {
  return {
    creatorId: OTHER_INSTRUCTOR,
    instructors: [],
    curriculum: { id: "curr-1", programId },
  };
}

test("a dean staff member views a syllabus in any program", async () => {
  const { canViewSyllabus } = loadServiceWithStub(seededStub());

  const staff = { id: "staff-1", role: "STAFF" };
  assert.equal(await canViewSyllabus(viewableSyllabus(BSIT), staff), true);
});

test("an unassigned chair views nothing at all", async () => {
  const { canViewSyllabus } = loadServiceWithStub(seededStub(null));

  const chair = { id: PC, role: "PC" };
  assert.equal(await canViewSyllabus(viewableSyllabus(BSIT), chair), false);
});

test("a chair views nothing outside their own program", async () => {
  const { canViewSyllabus } = loadServiceWithStub(seededStub("BLIS"));

  const chair = { id: PC, role: "PC" };
  assert.equal(await canViewSyllabus(viewableSyllabus(BSIT), chair), false);
});
