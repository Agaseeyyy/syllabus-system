"use strict";

// Regression tests for cross-term syllabus reading and owner/assignment access.
// Run: node --test tests/
//
// Every authenticated role may browse all syllabus records, including older
// terms. Creators and assigned instructors can edit; other readers are view-only.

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
        if (args.where?.id?.in) {
          return args.where.id.in
            .map((id) => syllabi.get(id))
            .filter(Boolean)
            .map((row) => ({ creatorId: row.creatorId, archived: row.archived }));
        }
        const rows = [...syllabi.values()].filter((row) => matches(row, args.where));
        if (args.orderBy) rows.sort((a, b) => sortCompare(a, b, args.orderBy));
        const { skip = 0, take = rows.length } = args;
        return rows.slice(skip, Math.abs(take) || rows.length);
      },
      deleteMany: async ({ where }) => {
        const ids = where.id.in.filter((id) => {
          const row = syllabi.get(id);
          return row && (!where.creatorId || row.creatorId === where.creatorId)
            && (!where.OR || where.OR.some(clause => matches(row, clause)));
        });
        ids.forEach((id) => syllabi.delete(id));
        return { count: ids.length };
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

  // A syllabus created by the PC.
  stub.syllabi.set("own-created", {
    id: "own-created",
    status: "DRAFT",
    creatorId: PC,
    instructorIds: [PC],
    courseId: "course-1",
    curriculumId: "curr-1",
    academicYear: "2025-2026",
    semester: "1st Semester",
    archived: false,
    updatedAt: new Date(1),
    courses: course("course-1", "IT 101"),
    curriculum: curriculum("curr-1", BSIT),
    instructors: [{ id: PC, name: "PC One", image: null }],
  });

  // A syllabus co-assigned to the PC but owned by the other instructor.
  stub.syllabi.set("co-assigned", {
    id: "co-assigned",
    status: "PENDING",
    creatorId: OTHER_INSTRUCTOR,
    instructorIds: [OTHER_INSTRUCTOR, PC],
    courseId: "course-2",
    curriculumId: "curr-1",
    academicYear: "2025-2026",
    semester: "2nd Semester",
    archived: false,
    updatedAt: new Date(2),
    courses: course("course-2", "IT 102"),
    curriculum: curriculum("curr-1", BSIT),
    instructors: [
      { id: OTHER_INSTRUCTOR, name: "Other", image: null },
      { id: PC, name: "PC One", image: null },
    ],
  });

  // A syllabus unrelated to the PC; it remains readable for reference.
  stub.syllabi.set("program-only", {
    id: "program-only",
    status: "PENDING",
    creatorId: OTHER_INSTRUCTOR,
    instructorIds: [OTHER_INSTRUCTOR],
    courseId: "course-3",
    curriculumId: "curr-1",
    academicYear: "2025-2026",
    semester: "2nd Semester",
    archived: false,
    updatedAt: new Date(3),
    courses: course("course-3", "IT 201"),
    curriculum: curriculum("curr-1", BSIT),
    instructors: [{ id: OTHER_INSTRUCTOR, name: "Other", image: null }],
  });

  // Archived rows appear only when includeArchived is requested.
  stub.syllabi.set("own-archived", {
    id: "own-archived",
    status: "APPROVED",
    creatorId: PC,
    instructorIds: [PC],
    courseId: "course-4",
    curriculumId: "curr-1",
    academicYear: "2023-2024",
    semester: "1st Semester",
    archived: true,
    updatedAt: new Date(4),
    courses: course("course-4", "IT 202"),
    curriculum: curriculum("curr-1", BSIT),
    instructors: [{ id: PC, name: "PC One", image: null }],
  });

  // A syllabus from another curriculum and academic year.
  stub.syllabi.set("placement-only", {
    id: "placement-only",
    status: "PENDING",
    creatorId: "someone-else",
    instructorIds: ["someone-else"],
    courseId: "course-5",
    curriculumId: "curr-2",
    academicYear: "2024-2025",
    semester: "2nd Semester",
    archived: false,
    updatedAt: new Date(5),
    courses: course("course-5", "IT 301"),
    curriculum: curriculum("curr-2", BSIT),
    instructors: [{ id: "someone-else", name: "Someone", image: null }],
  });

  // Retain placement data to ensure list visibility no longer depends on it.
  stub.placements.set(OTHER_INSTRUCTOR, [{ courseId: "course-5", curriculumId: "curr-2" }]);

  return stub;
}

// --- tests -------------------------------------------------------------------

test("syllabi list includes every owner across every semester when archived rows are requested", async () => {
  const stub = seededStub();

  const { listSyllabus } = loadServiceWithStub(stub);
  const rows = await listSyllabus({ userId: PC, includeArchived: true });

  const ids = rows.map((row) => row.id).sort();
  assert.deepEqual(ids, ["co-assigned", "own-archived", "own-created", "placement-only", "program-only"]);
  assert.equal(rows.find((row) => row.id === "program-only").creatorId, OTHER_INSTRUCTOR);
});

test("default syllabus list hides archived rows but remains cross-owner", async () => {
  const stub = seededStub();

  const { listSyllabus } = loadServiceWithStub(stub);
  const rows = await listSyllabus({ userId: PC });

  const ids = rows.map((row) => row.id).sort();
  assert.deepEqual(ids, ["co-assigned", "own-created", "placement-only", "program-only"]);
});

test("academic-year filters retain all semesters and owners in that year", async () => {
  const stub = seededStub();

  const { listSyllabus } = loadServiceWithStub(stub);
  const rows = await listSyllabus({ userId: OTHER_INSTRUCTOR, academicYear: "2025-2026" });

  const ids = rows.map((row) => row.id).sort();
  assert.deepEqual(ids, ["co-assigned", "own-created", "program-only"]);
});

// --- row view scope ----------------------------------------------------------

// canViewSyllabus allows any authenticated application role to read. Edit paths
// separately require ownership or an instructor assignment.
function viewableSyllabus(programId) {
  return {
    creatorId: OTHER_INSTRUCTOR,
    instructors: [],
    curriculum: { id: "curr-1", programId },
  };
}

test("an authenticated role views a syllabus in any program", async () => {
  const { canViewSyllabus } = loadServiceWithStub(seededStub());

  const instructor = { id: "instructor-1", role: "INSTRUCTOR" };
  assert.equal(await canViewSyllabus(viewableSyllabus(BSIT), instructor), true);
});

test("an unassigned program chair can view syllabi as read-only", async () => {
  const { canViewSyllabus } = loadServiceWithStub(seededStub(null));

  const chair = { id: PC, role: "PC" };
  assert.equal(await canViewSyllabus(viewableSyllabus(BSIT), chair), true);
});

test("syllabus access still requires an authenticated user", async () => {
  const { canViewSyllabus } = loadServiceWithStub(seededStub("BLIS"));

  assert.equal(await canViewSyllabus(viewableSyllabus(BSIT), null), false);
});

test("admin and dean staff can explicitly delete repository syllabi", async () => {
  for (const role of ["ADMIN", "STAFF"]) {
    const stub = seededStub();
    const { deleteSyllabus } = loadServiceWithStub(stub);

    const result = await deleteSyllabus({
      ids: ["own-archived"],
      userId: `${role.toLowerCase()}-1`,
      actor: { id: `${role.toLowerCase()}-1`, role },
      allowArchived: true,
    });

    assert.equal(result.count, 1);
    assert.equal(stub.syllabi.has("own-archived"), false);
  }
});

test("My Syllabi deletion rejects archived and mixed selections without deleting anything", async () => {
  for (const role of ["INSTRUCTOR", "PC", "ADMIN", "STAFF"]) {
    for (const ids of [["own-archived"], ["own-created", "own-archived"]]) {
      const stub = seededStub();
      const { deleteSyllabus } = loadServiceWithStub(stub);
      await assert.rejects(
        deleteSyllabus({ ids, actor: { id: PC, role } }),
        error => error.status === 409,
      );
      assert.equal(stub.syllabi.has("own-created"), true);
      assert.equal(stub.syllabi.has("own-archived"), true);
    }
  }
});

test("ordinary syllabus deletion still supports legacy null and false archived flags", async () => {
  for (const archived of [null, false]) {
    const stub = seededStub();
    stub.syllabi.get("own-created").archived = archived;
    const { deleteSyllabus } = loadServiceWithStub(stub);
    const result = await deleteSyllabus({ ids: ["own-created"], userId: PC });
    assert.equal(result.count, 1);
    assert.equal(stub.syllabi.has("own-created"), false);
  }
});

test("instructors and program chairs cannot opt into repository deletion", async () => {
  for (const role of ["INSTRUCTOR", "PC"]) {
    const stub = seededStub();
    const { deleteSyllabus } = loadServiceWithStub(stub);
    await assert.rejects(
      deleteSyllabus({ ids: ["own-archived"], actor: { id: PC, role }, allowArchived: true }),
      error => error.status === 403,
    );
    assert.equal(stub.syllabi.has("own-archived"), true);
  }
});

test("a syllabus archived after the delete precheck is not deleted", async () => {
  const stub = seededStub();
  const findMany = stub.prisma.syllabus.findMany;
  stub.prisma.syllabus.findMany = async args => {
    const rows = await findMany(args);
    stub.syllabi.get("own-created").archived = true;
    return rows;
  };
  const { deleteSyllabus } = loadServiceWithStub(stub);
  const result = await deleteSyllabus({ ids: ["own-created"], userId: PC });
  assert.equal(result.count, 0);
  assert.equal(stub.syllabi.has("own-created"), true);
});

test("instructors and program chairs cannot delete another owner's syllabus", async () => {
  for (const role of ["INSTRUCTOR", "PC"]) {
    const stub = seededStub();
    const { deleteSyllabus } = loadServiceWithStub(stub);
    const actor = { id: `${role.toLowerCase()}-1`, role };

    await assert.rejects(
      deleteSyllabus({ ids: ["co-assigned"], userId: actor.id, actor }),
      (error) => error.status === 403,
    );
    assert.equal(stub.syllabi.has("co-assigned"), true);
  }
});
