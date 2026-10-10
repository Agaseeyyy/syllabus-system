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
  const calls = { courseFindFirst: [], curriculumCourseFindMany: [], curriculumFindMany: 0 };
  const courses = new Map(); // lowercase courseCode -> row
  const placements = new Map(); // courseId -> [{ curriculumId, programName }]
  const curricula = new Map(); // curriculumId -> programName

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
      findMany: async (args) => {
        calls.curriculumCourseFindMany.push(args);
        return (placements.get(args.where.courseId) || []).map((p) => ({
          curriculumId: p.curriculumId,
          curriculum: { program: { name: curricula.get(p.curriculumId) || p.programName || "" } },
        }));
      },
    },
    curriculum: {
      findMany: async () => {
        calls.curriculumFindMany += 1;
        return [...curricula.entries()].map(([id, programName]) => ({
          id,
          program: { name: programName },
        }));
      },
    },
  };
  return { prisma, calls, courses, placements, curricula };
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

function seedCourse(stub, { id, courseCode, title = "", units = 3, curriculumId = null, programName = "" }) {
  stub.courses.set(courseCode.toLowerCase(), { id, courseCode, title, units });
  if (curriculumId) {
    stub.placements.set(id, [{ curriculumId, programName }]);
    stub.curricula.set(curriculumId, programName);
  }
}

function seedPlacement(stub, { courseId, curriculumId, programName = "" }) {
  const list = stub.placements.get(courseId) || [];
  list.push({ curriculumId, programName });
  stub.placements.set(courseId, list);
  stub.curricula.set(curriculumId, programName);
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

test("table labels detect the syllabus course instead of its prerequisite", async () => {
  const stub = makeStub();
  seedCourse(stub, { id: "research", courseCode: "ITA 315", curriculumId: "bsit", programName: "BSIT" });
  seedCourse(stub, { id: "prerequisite", courseCode: "IT 3110" });
  const text = [
    "A.\tDEGREE PROGRAM\t:\tBachelor of Science in Information Technology",
    "B.\tCourse code\t:\tITA 315",
    "C.\tCOURSE\tname\t:\tMethods of Research in Computing",
    "D.\tCredit units\t:\t3",
    "G. PRE/CO-REQUISITE/S\t:\tNONE/IT 3110",
  ].join("\n");
  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({ extractedText: text });
    assert.equal(result.courseId, "research");
    assert.equal(result.curriculumId, "bsit");
    assert.equal(result.courseNotFound, false);
  });
  assert.deepEqual(stub.calls.courseFindFirst.map((call) => call.where.courseCode.equals), ["ITA 315"]);
});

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
  assert.equal(stub.calls.curriculumCourseFindMany.length, 0);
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

// --- CSPC template header stamps must never bind -----------------------------

// The CSPC template's page-1 header (ISO 9001:2015 stamp, "SY 2025 - 2026"
// line) precedes the course-info block in the extraction order and
// pattern-matches as a course code.
const CSPC_TEXT = [
  "Republic of the Philippines",
  "CAMARINES SUR POLYTECHNIC COLLEGES",
  "ISO 9001:2015",
  "CSPC-F-COL-13",
  "SYLLABUS IN WEB SYSTEMS AND TECHNOLOGIES 3",
  "1st Semester, SY 2025 - 2026",
  "I. COURSE INFORMATION",
  "A. DEGREE PROGRAM : Bachelor of Science in Information Technology",
  "B. COURSE CODE : ITEC 321",
  "C. COURSE NAME : Web Systems and Technologies 3",
  "D. CREDIT UNITS : 3.0",
  "F. PRE/CO-REQUISITE : ITEC 311",
].join("\n");

test("ISO/SY header stamps never bind; labeled course code wins", async () => {
  const stub = makeStub();
  seedCourse(stub, { id: "itec321", courseCode: "ITEC 321", title: "Web Systems and Technologies 3", curriculumId: "curr-bsit", programName: "Bachelor of Science in Information Technology" });

  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({ extractedText: CSPC_TEXT });

    assert.equal(result.courseNotFound, false);
    assert.equal(result.courseId, "itec321");
    assert.equal(result.curriculumId, "curr-bsit");
  });

  const queried = stub.calls.courseFindFirst.map((c) => c.where.courseCode.equals);
  assert.ok(
    queried.every((c) => !/^(ISO|SY|AY)\b/.test(c)),
    `header stamps must not be queried, got: ${queried.join(", ")}`,
  );
});

test("header stamps are skipped even without a course-code label", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({
      extractedText: "ISO 9001:2015\n1st Semester, SY 2025 - 2026\nCourse Title: Independent Study",
    });

    assert.equal(result.courseNotFound, true);
    assert.equal(result.detectedCourse.courseCode, "");
  });
});

// --- curriculum placement picked by the document's degree program ------------

test("course placed in multiple curricula picks the one matching the degree program", async () => {
  const stub = makeStub();
  seedCourse(stub, { id: "itec321", courseCode: "ITEC 321", curriculumId: "curr-blis", programName: "Bachelor of Science in Library and Information Science" });
  seedPlacement(stub, { courseId: "itec321", curriculumId: "curr-bsit", programName: "Bachelor of Science in Information Technology" });

  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({ extractedText: CSPC_TEXT });

    assert.equal(result.courseNotFound, false);
    assert.equal(result.curriculumId, "curr-bsit");
  });
});

test("program acronym in the document still matches the stored program", async () => {
  const stub = makeStub();
  seedCourse(stub, { id: "itec321", courseCode: "ITEC 321", curriculumId: "curr-blis", programName: "Bachelor of Science in Library and Information Science" });
  seedPlacement(stub, { courseId: "itec321", curriculumId: "curr-bsit", programName: "Bachelor of Science in Information Technology" });

  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({
      extractedText: "Course Code: ITEC 321\nDegree Program : BSIT",
    });

    assert.equal(result.curriculumId, "curr-bsit");
  });
});

test("course not found prefills the degree program and suggested curriculum", async () => {
  const stub = makeStub();
  stub.curricula.set("curr-bsit", "Bachelor of Science in Information Technology");
  stub.curricula.set("curr-blis", "Bachelor of Science in Library and Information Science");

  await withStub(stub, async () => {
    const { detectCourseAndCurriculum } = freshResolver();
    const result = await detectCourseAndCurriculum({ extractedText: CSPC_TEXT });

    assert.equal(result.courseNotFound, true);
    assert.equal(result.detectedCourse.courseCode, "ITEC 321");
    assert.equal(result.detectedCourse.degreeProgram, "Bachelor of Science in Information Technology");
    assert.equal(result.suggestedCurriculumId, "curr-bsit");
  });
});
