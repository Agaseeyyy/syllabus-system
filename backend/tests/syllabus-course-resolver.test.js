"use strict";

// Course-detection tests for import/course-resolver.js with an in-memory
// prisma stub. Run: node --test tests/

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const resolverPath = path.resolve(__dirname, "..", "src", "modules", "syllabus", "import", "course-resolver.js");

// --- in-memory prisma stub -------------------------------------------------

function makeStub() {
  const calls = { courseFindFirst: [], curriculumCourseFindFirst: [] };
  const courses = new Map(); // lowercase courseCode -> row
  const placements = new Map(); // courseId -> curriculumId

  const prisma = {
    courses: {
      findFirst: async (args) => {
        calls.courseFindFirst.push(args);
        const code = args.where.courseCode.equals.toLowerCase();
        const row = courses.get(code);
        return row ? { ...row } : null;
      },
      findUnique: async (args) => {
        const row = [...courses.values()].find((c) => c.id === args.where.id);
        return row
          ? { courseCode: row.courseCode, title: row.title, units: row.units }
          : null;
      },
    },
    curriculumCourse: {
      findFirst: async (args) => {
        calls.curriculumCourseFindFirst.push(args);
        const curriculumId = placements.get(args.where.courseId);
        return curriculumId ? { curriculumId } : null;
      },
    },
  };
  return { prisma, calls, courses, placements };
}

function withStub(stub, fn) {
  const original = dbModule.prisma;
  dbModule.prisma = stub.prisma;
  return Promise.resolve(fn()).finally(() => {
    dbModule.prisma = original;
  });
}

function freshResolver() {
  delete require.cache[require.resolve(resolverPath)];
  return require(resolverPath);
}

function seedCourse(stub, { id, courseCode, title = "", units = 3, curriculumId = null }) {
  stub.courses.set(courseCode.toLowerCase(), { id, courseCode, title, units });
  if (curriculumId) stub.placements.set(id, curriculumId);
}

// The document's own code (ITEC 321, deleted) appears before a
// prerequisite-line code (IT 3211).
const DOC_TEXT = [
  "UNIVERSITY OF THE PHILIPPINES",
  "Course Code: ITEC 321",
  "Course Title: Web Systems and Technologies 3",
  "Credit Units: 3",
  "Prerequisite: IT 3211 - Capstone Project 1",
].join("\n");

// --- deleted own course: prompt, never bind to a later code ----------------

test("deleted course prompts instead of binding to a later code in the document", async () => {
  const stub = makeStub();
  seedCourse(stub, { id: "capstone", courseCode: "IT 3211", title: "Capstone Project 1" });

  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({ extractedText: DOC_TEXT });

    assert.equal(result.courseNotFound, true);
    assert.equal(result.courseId, null);
    assert.equal(result.curriculumId, null);
    assert.equal(result.detectedCourse.courseCode, "ITEC 321");
    assert.equal(result.detectedCourse.title, "Web Systems and Technologies 3");
    assert.equal(result.detectedCourse.units, 3);
  });

  const queried = stub.calls.courseFindFirst.map((c) => c.where.courseCode.equals);
  assert.ok(
    queried.every((c) => c.toLowerCase().startsWith("itec")),
    `only the document's own code is queried, got: ${queried.join(", ")}`,
  );
});

// --- normal bind ------------------------------------------------------------

test("existing course with curriculum placement binds without prompting", async () => {
  const stub = makeStub();
  seedCourse(stub, { id: "itec321", courseCode: "ITEC 321", title: "Web Systems and Technologies 3", curriculumId: "curr-1" });

  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({ extractedText: DOC_TEXT });

    assert.equal(result.courseNotFound, false);
    assert.equal(result.courseId, "itec321");
    assert.equal(result.curriculumId, "curr-1");
  });
});

test("compact document code matches a spaced DB code", async () => {
  const stub = makeStub();
  seedCourse(stub, { id: "itec321", courseCode: "ITEC 321", curriculumId: "curr-1" });

  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({
      extractedText: "Course Code: ITEC321\nCourse Title: Web Systems 3",
    });

    assert.equal(result.courseNotFound, false);
    assert.equal(result.courseId, "itec321");
  });
});

// --- prompts for placement ---------------------------------------------------

test("existing course without curriculum placement prompts with its DB details", async () => {
  const stub = makeStub();
  seedCourse(stub, { id: "itec321", courseCode: "ITEC 321", title: "Web Systems and Technologies 3", units: 2 });

  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({ extractedText: DOC_TEXT });

    assert.equal(result.courseNotFound, true);
    assert.equal(result.courseId, "itec321");
    assert.equal(result.curriculumId, null);
    assert.equal(result.detectedCourse.courseCode, "ITEC 321");
    assert.equal(result.detectedCourse.title, "Web Systems and Technologies 3");
    assert.equal(result.detectedCourse.units, 2);
  });
});

// --- explicit targeting short-circuits --------------------------------------

test("explicit courseId and curriculumId bypass detection entirely", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({
      extractedText: DOC_TEXT,
      courseId: "c1",
      curriculumId: "k1",
    });

    assert.deepEqual(result, { courseId: "c1", curriculumId: "k1", courseNotFound: false });
  });

  assert.equal(stub.calls.courseFindFirst.length, 0);
  assert.equal(stub.calls.curriculumCourseFindFirst.length, 0);
});

test("document with no code-like text prompts with empty prefill", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({
      extractedText: "Course Title: Independent Study\nCredit Units: 3",
    });

    assert.equal(result.courseNotFound, true);
    assert.equal(result.courseId, null);
    assert.equal(result.detectedCourse.courseCode, "");
    assert.equal(result.detectedCourse.title, "Independent Study");
  });
});
