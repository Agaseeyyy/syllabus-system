"use strict";

// Active-term placement gate tests.
// Run: node --test tests/academic-term.test.js
//
// A course placement belongs to one semester of the curriculum. Syllabus creation
// must reject a placement that is not the semester in system settings, so an
// instructor cannot start next term's syllabus early or reopen a finished one.
// An unconfigured academic year or an unrecognized semester skips the gate.
// A syllabus archived for an academic year also blocks a new one for that year,
// so a term that was closed cannot be restarted.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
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
const settingsIndexPath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "settings",
  "index.js",
);
const settingsServicePath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "settings",
  "settings.service.js",
);

const DRAFT_PAYLOAD = {
  courseId: "course-1",
  curriculumId: "curriculum-1",
  templateId: "template-1",
};

function makeStub({
  academicYear,
  semester,
  placementSemester,
  existingSyllabus = null,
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
      findFirst: async () => existingSyllabus,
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
      findUnique: async () => ({ courseCode: "CS101", title: "Intro", units: 3 }),
    },
    curriculumCourse: {
      findUnique: async () => ({
        semester: placementSemester,
        yearLevel: [1],
        courseDescription: null,
        prerequisites: null,
        instructors: [{ id: "instructor-1" }],
        curriculum: { id: "curriculum-1", name: "BSIT", program: { id: "p", name: "BSIT" } },
      }),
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
  delete require.cache[require.resolve(settingsServicePath)];
  delete require.cache[require.resolve(settingsIndexPath)];
  delete require.cache[require.resolve(syllabusServicePath)];
  return require(syllabusServicePath);
}

async function runCreateDraft(stubOptions) {
  const stub = makeStub(stubOptions);
  let error = null;
  await withStub(stub, async () => {
    const { createDraft } = freshSyllabusService();
    await createDraft(DRAFT_PAYLOAD, { creatorId: "instructor-1" }).catch((err) => {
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

test("createDraft rejects a new syllabus for an academic year that was already closed", async () => {
  const { stub, error } = await runCreateDraft({
    academicYear: "2026-2027",
    semester: "1st Semester",
    placementSemester: "1st Semester",
    existingSyllabus: { id: "syllabus-closed", archived: true },
  });

  assert.ok(error, "a closed term must not be restartable");
  assert.equal(
    error.message,
    "A syllabus already exists for this course, curriculum, and academic year.",
  );
  assert.equal(error.status, 409);
  assert.equal(error.data.existingSyllabusId, "syllabus-closed");
  assert.equal(stub.calls.create.length, 0, "no second row may be written");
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
