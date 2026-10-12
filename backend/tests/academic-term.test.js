"use strict";

// Active-term placement gate tests.
// Run: node --test tests/academic-term.test.js
//
// A course placement belongs to one semester of the curriculum. Syllabus creation
// must reject a placement that is not the semester in system settings, so an
// instructor cannot start next term's syllabus early or reopen a finished one.
// An unconfigured academic year or an unrecognized semester skips the gate.
// A syllabus, including an archived one, blocks a second draft for the same
// course placement and semester while allowing a separate semester's syllabus.
//
// The file also covers who may open a draft at all: an instructor only for a
// placement that names them, a Program Chair or dean staff only inside the
// program assigned to their account.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const { ROLES } = require(path.resolve(
  __dirname,
  "..",
  "src",
  "shared",
  "constants",
  "roles.js",
));
const academicTerm = require(path.resolve(
  __dirname,
  "..",
  "src",
  "shared",
  "utils",
  "academic-term.js",
));

const syllabusServicePath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "syllabus",
  "syllabus.service.js",
);

const DRAFT_PAYLOAD = {
  courseId: "course-1",
  curriculumId: "curriculum-1",
  templateId: "template-1",
};

// The stubbed course placement names "instructor-1" and belongs to program "p". A
// reviewer's own programId decides whether the PC/dean-staff create is allowed,
// so tests override it through `reviewerProgramId`.
const ASSIGNED_INSTRUCTOR = { id: "instructor-1", role: ROLES.INSTRUCTOR };
const OUTSIDER_INSTRUCTOR = { id: "instructor-2", role: ROLES.INSTRUCTOR };
const CHAIR = { id: "pc-1", role: ROLES.PC };
const DEAN_STAFF = { id: "staff-1", role: ROLES.STAFF };

function makeStub({
  academicYear,
  semester,
  placementSemester,
  existingSyllabus = null,
  reviewerProgramId = "p",
  placement = {
    semester: placementSemester,
    yearLevel: [1],
    courseDescription: null,
    prerequisites: null,
    instructors: [{ id: "instructor-1" }],
    curriculum: { id: "curriculum-1", name: "BSIT", program: { id: "p", name: "BSIT" } },
  },
}) {
  const calls = { create: [] };

  const prisma = {
    systemSettings: {
      findUnique: async () => ({
        id: "default",
        academicYear,
        semester,
        termWeeks: 18,
      }),
    },
    syllabus: {
      findFirst: async ({ where }) => {
        if (where.semester && existingSyllabus?.semester !== where.semester) return null;
        return existingSyllabus;
      },
      create: async ({ data }) => {
        calls.create.push(data);
        return { id: "syllabus-1", ...data };
      },
    },
    template: {
      findFirst: async () => ({
        id: "template-1",
        structure: { variables: [], loops: [] },
        lockedFields: {},
      }),
    },
    courses: {
      findUnique: async () => ({
        courseCode: "CS101",
        title: "Intro",
        units: 3,
        status: "APPROVED",
      }),
    },
    curriculumCourse: {
      findUnique: async () => placement,
    },
    user: {
      findUnique: async () => ({ programId: reviewerProgramId }),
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

function freshSyllabusService() {
  // Services capture `prisma` when they are first required, so a cached copy
  // keeps querying the previous test's stub. Reload the whole module tree on
  // every run; src/shared stays cached because withStub swaps the client on
  // that module object, and re-requiring it would lose the stub.
  // program-scope is the exception — it now lives in src/shared but still
  // binds the client at require time, so it has to be dropped with the modules.
  const modulesDir = path.resolve(__dirname, "..", "src", "modules");
  for (const id of Object.keys(require.cache)) {
    if (id.startsWith(modulesDir)) delete require.cache[id];
  }
  delete require.cache[
    require.resolve(path.resolve(__dirname, "..", "src", "shared", "lib", "program-scope.js"))
  ];
  return require(syllabusServicePath);
}

async function runCreateDraft(stubOptions, actor = ASSIGNED_INSTRUCTOR) {
  const stub = makeStub(stubOptions);
  let error = null;
  await withStub(stub, async () => {
    const { createDraft } = freshSyllabusService();
    await createDraft(DRAFT_PAYLOAD, { creatorId: actor?.id, actor }).catch((err) => {
      error = err;
    });
  });
  return { stub, error };
}

function assertNotBlockedByTerm(error) {
  assert.ok(
    !error || !/active term/.test(error.message),
    `the term gate must not block this placement, got: ${error?.message}`,
  );
}

// --- createDraft -------------------------------------------------------------

test("createDraft rejects a placement that belongs to a later semester", async () => {
  const { error } = await runCreateDraft({
    academicYear: "2026-2027",
    semester: "1st Semester",
    placementSemester: "2nd Semester",
  });

  assert.ok(error, "createDraft must reject an upcoming placement");
  assert.equal(error.message, "Syllabus creation opens in 2nd Semester. The active term is 1st Semester.");
  assert.equal(error.status, 400);
});

test("createDraft rejects a placement whose semester has ended", async () => {
  const { error } = await runCreateDraft({
    academicYear: "2026-2027",
    semester: "2nd Semester",
    placementSemester: "1st Semester",
  });

  assert.ok(error, "createDraft must reject a finished placement");
  assert.equal(error.message, "1st Semester has ended. The active term is 2nd Semester.");
});

test("createDraft accepts the placement of the active semester", async () => {
  const { stub, error } = await runCreateDraft({
    academicYear: "2026-2027",
    semester: "1st Semester",
    placementSemester: "1st Semester",
  });

  assertNotBlockedByTerm(error);
  assert.equal(stub.calls.create.length, 1, "the draft row must be written");
});

test("createDraft accepts a legacy short semester form that matches the active term", async () => {
  const { stub, error } = await runCreateDraft({
    academicYear: "2026-2027",
    semester: "2nd Semester",
    placementSemester: "2nd",
  });

  assertNotBlockedByTerm(error);
  assert.equal(stub.calls.create.length, 1);
});

test("createDraft skips the gate until an academic year is configured", async () => {
  const { stub, error } = await runCreateDraft({
    academicYear: "",
    semester: "1st Semester",
    placementSemester: "2nd Semester",
  });

  assertNotBlockedByTerm(error);
  assert.equal(stub.calls.create.length, 1, "a fresh install must not be locked out");
});

test("createDraft skips the gate for a semester outside the term order", async () => {
  const { stub, error } = await runCreateDraft({
    academicYear: "2026-2027",
    semester: "Midterm",
    placementSemester: "1st Semester",
  });

  assertNotBlockedByTerm(error);
  assert.equal(stub.calls.create.length, 1);
});

test("createDraft rejects an archived syllabus for the same semester", async () => {
  const { stub, error } = await runCreateDraft({
    academicYear: "2026-2027",
    semester: "1st Semester",
    placementSemester: "1st Semester",
    existingSyllabus: { id: "syllabus-closed", archived: true, semester: "1st Semester" },
  });

  assert.ok(error, "a closed term must not be restartable");
  assert.equal(
    error.message,
    "A syllabus already exists for this course, curriculum, academic year, and semester.",
  );
  assert.equal(error.status, 409);
  assert.equal(error.data.existingSyllabusId, "syllabus-closed");
  assert.equal(stub.calls.create.length, 0, "no second row may be written");
});

test("createDraft permits the same course placement in a different semester", async () => {
  const { stub, error } = await runCreateDraft({
    academicYear: "2026-2027",
    semester: "2nd Semester",
    placementSemester: "2nd Semester",
    existingSyllabus: { id: "syllabus-first-semester", archived: true, semester: "1st Semester" },
  });

  assertNotBlockedByTerm(error);
  assert.equal(stub.calls.create.length, 1, "the separate semester draft must be written");
});

// --- create scope ------------------------------------------------------------

const ACTIVE_TERM = {
  academicYear: "2026-2027",
  semester: "1st Semester",
  placementSemester: "1st Semester",
};

function assertBlockedWith(error, message, status) {
  assert.ok(error, `the create must be rejected with: ${message}`);
  assert.equal(error.message, message);
  assert.equal(error.status, status);
}

test("createDraft lets a Program Chair draft a colleague's course in their own program", async () => {
  const { stub, error } = await runCreateDraft(ACTIVE_TERM, CHAIR);

  assert.equal(error, null, error?.message);
  assert.equal(stub.calls.create.length, 1);
});

test("createDraft lets a dean staff draft a course they do not teach, in any program", async () => {
  const { stub, error } = await runCreateDraft(ACTIVE_TERM, DEAN_STAFF);

  assert.equal(error, null, error?.message);
  assert.equal(stub.calls.create.length, 1);
});

test("createDraft rejects a Program Chair drafting a course outside their program", async () => {
  const { stub, error } = await runCreateDraft(
    { ...ACTIVE_TERM, reviewerProgramId: "other-program" },
    CHAIR,
  );

  assertBlockedWith(error, "You can only manage records in your own program.", 403);
  assert.equal(stub.calls.create.length, 0, "no row may be written for another program");
});

test("createDraft rejects a Program Chair whose account has no program", async () => {
  const { error } = await runCreateDraft(
    { ...ACTIVE_TERM, reviewerProgramId: null },
    CHAIR,
  );

  assertBlockedWith(
    error,
    "Your account is not assigned to a program. An administrator must set it first.",
    403,
  );
});

test("createDraft lets an instructor draft a placement that names them", async () => {
  const { stub, error } = await runCreateDraft(ACTIVE_TERM, ASSIGNED_INSTRUCTOR);

  assert.equal(error, null, error?.message);
  assert.equal(stub.calls.create.length, 1);
});

test("createDraft rejects a placement that does not name the instructor", async () => {
  const { stub, error } = await runCreateDraft(ACTIVE_TERM, OUTSIDER_INSTRUCTOR);

  assertBlockedWith(error, "You are not assigned to this course placement.", 403);
  assert.equal(stub.calls.create.length, 0, "no row may be written for someone else's course");
});

test("createDraft lets an admin draft a placement nobody is assigned to", async () => {
  const { stub, error } = await runCreateDraft(ACTIVE_TERM, {
    id: "admin-1",
    role: ROLES.ADMIN,
  });

  assert.equal(error, null, error?.message);
  assert.equal(stub.calls.create.length, 1);
});

test("createDraft rejects a course that has no placement in that curriculum", async () => {
  const { error } = await runCreateDraft(
    { ...ACTIVE_TERM, placement: null },
    ASSIGNED_INSTRUCTOR,
  );

  assertBlockedWith(error, "This course is not placed in the selected curriculum.", 400);
});

test("createDraft fails closed when the caller carries no identity", async () => {
  const { stub, error } = await runCreateDraft(ACTIVE_TERM, null);

  assertBlockedWith(error, "Cannot identify the user creating this syllabus.", 403);
  assert.equal(stub.calls.create.length, 0);
});

// --- pure term rule ----------------------------------------------------------

test("the term order ranks 1st before 2nd before Summer", () => {
  assert.equal(academicTerm.getPlacementTermStatus("Summer", "1st Semester"), "upcoming");
  assert.equal(academicTerm.getPlacementTermStatus("1st Semester", "2nd Semester"), "closed");
  assert.equal(academicTerm.getPlacementTermStatus("2nd Semester", "2nd Semester"), "open");
});

test("unclassified semesters report unknown instead of blocking", () => {
  for (const value of ["", null, undefined, "Midterm", "Quarter 1"]) {
    assert.equal(academicTerm.getPlacementTermStatus(value, "1st Semester"), "unknown");
    assert.equal(academicTerm.getPlacementTermStatus("1st Semester", value), "unknown");
    assert.equal(academicTerm.getPlacementTermBlockMessage(value, "1st Semester"), null);
  }
});
