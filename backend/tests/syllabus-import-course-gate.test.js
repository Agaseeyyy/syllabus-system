"use strict";

// Early course-decision gate for syllabus import.
// Run: node --test tests/syllabus-import-course-gate.test.js
//
// Two layers are covered here:
// 1. evaluateImportCourseDecision, the pure gate in import/course-resolver.js
//    (not_found, missing_code, selected mismatch, normalized match, and the
//    allowCourseOverride opt-in).
// 2. analyzeImportedFile itself with the leaf extractor/mapper/selection/SDG
//    modules and prisma replaced by counting stubs, proving the decision
//    path returns before any AI mapping call and that an explicit override
//    is what lets mapping run. Services destructure prisma and their leaf
//    imports when first required, so each case drops the cached module tree
//    and re-requires the service while the stubs are installed (the same
//    pattern as syllabus-import-placement.test.js).

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const {
  normalizeCourseCode,
  courseCodesMatch,
  extractDocumentCourseIdentity,
  parseCourseOverrideFlag,
  evaluateImportCourseDecision,
} = require("../src/modules/syllabus/import/course-resolver");

// --- pure gate ---------------------------------------------------------------

const PROCEED = {
  requiresCourseDecision: false,
  decision: null,
  courseCodeMissing: false,
  courseNotFound: false,
  courseMismatch: false,
};

test("code comparison ignores case and spacing", () => {
  assert.equal(normalizeCourseCode(" itec  321 "), "ITEC321");
  assert.equal(normalizeCourseCode("ITEC\t321"), "ITEC321");
  assert.equal(normalizeCourseCode(""), "");
  assert.equal(courseCodesMatch("ITEC 321", "itec321"), true);
  assert.equal(courseCodesMatch("ITEC 321", "ITA 315"), false);
  assert.equal(courseCodesMatch("", "ITEC 321"), false);
});

test("not_found: document code with no DB course and no selected course asks", () => {
  const result = evaluateImportCourseDecision({
    documentCourseCode: "ITEC 321",
    hasSelectedCourse: false,
    resolvedCourseId: null,
    resolvedProgramId: null,
    courseNotFound: true,
  });
  assert.deepEqual(result, {
    requiresCourseDecision: true,
    decision: "not_found",
    courseCodeMissing: false,
    courseNotFound: true,
    courseMismatch: false,
  });
});

test("missing_code: no readable document code asks even with a selected course", () => {
  for (const hasSelectedCourse of [false, true]) {
    const result = evaluateImportCourseDecision({
      documentCourseCode: "  ",
      selectedCourseCode: "ITEC 321",
      hasSelectedCourse,
      resolvedCourseId: hasSelectedCourse ? "c1" : null,
      resolvedProgramId: hasSelectedCourse ? "p1" : null,
      courseNotFound: true,
    });
    assert.equal(result.requiresCourseDecision, true);
    assert.equal(result.decision, "missing_code");
    assert.equal(result.courseCodeMissing, true);
    assert.equal(result.courseNotFound, false);
  }
});

test("mismatch: document code differs from the selected course code", () => {
  const result = evaluateImportCourseDecision({
    documentCourseCode: "ITEC 321",
    selectedCourseCode: "ITA 315",
    hasSelectedCourse: true,
    resolvedCourseId: "c-ita",
    resolvedProgramId: "p1",
  });
  assert.deepEqual(result, {
    requiresCourseDecision: true,
    decision: "mismatch",
    courseCodeMissing: false,
    courseNotFound: false,
    courseMismatch: true,
  });
});

test("normalized match: spacing/case differences proceed without asking", () => {
  const result = evaluateImportCourseDecision({
    documentCourseCode: " itec  321 ",
    selectedCourseCode: "ITEC321",
    hasSelectedCourse: true,
    resolvedCourseId: "c1",
    resolvedProgramId: "p1",
  });
  assert.deepEqual(result, PROCEED);
});

test("no selected course but detection resolved a course and program proceeds", () => {
  const result = evaluateImportCourseDecision({
    documentCourseCode: "ITEC 321",
    hasSelectedCourse: false,
    resolvedCourseId: "c1",
    resolvedProgramId: "p1",
    courseNotFound: false,
  });
  assert.deepEqual(result, PROCEED);
});

test("matched selected course without a program placement still asks (not_found)", () => {
  const result = evaluateImportCourseDecision({
    documentCourseCode: "ITEC 321",
    selectedCourseCode: "ITEC 321",
    hasSelectedCourse: true,
    resolvedCourseId: "c1",
    resolvedProgramId: null,
  });
  assert.equal(result.requiresCourseDecision, true);
  assert.equal(result.decision, "not_found");
});

test("override with a resolved course+program target proceeds", () => {
  for (const documentCourseCode of ["ITEC 321", ""]) {
    const result = evaluateImportCourseDecision({
      documentCourseCode,
      selectedCourseCode: "ITA 315",
      hasSelectedCourse: true,
      resolvedCourseId: "c-ita",
      resolvedProgramId: "p1",
      allowCourseOverride: true,
    });
    assert.deepEqual(result, PROCEED);
  }
});

test("override without a complete target does not bypass the decision", () => {
  const mismatchNoProgram = evaluateImportCourseDecision({
    documentCourseCode: "ITEC 321",
    selectedCourseCode: "ITA 315",
    hasSelectedCourse: true,
    resolvedCourseId: "c-ita",
    resolvedProgramId: null,
    allowCourseOverride: true,
  });
  assert.equal(mismatchNoProgram.requiresCourseDecision, true);
  assert.equal(mismatchNoProgram.decision, "mismatch");

  const notFoundNoTarget = evaluateImportCourseDecision({
    documentCourseCode: "ITEC 321",
    hasSelectedCourse: false,
    resolvedCourseId: null,
    resolvedProgramId: null,
    courseNotFound: true,
    allowCourseOverride: true,
  });
  assert.equal(notFoundNoTarget.requiresCourseDecision, true);
  assert.equal(notFoundNoTarget.decision, "not_found");
});

test("override flag accepts only explicit true forms", () => {
  for (const value of [true, "true", "1"]) assert.equal(parseCourseOverrideFlag(value), true, String(value));
  for (const value of [false, "false", "0", "yes", "", undefined, null]) {
    assert.equal(parseCourseOverrideFlag(value), false, String(value));
  }
});

test("document identity reads code, title, and units and skips header stamps", () => {
  const identity = extractDocumentCourseIdentity([
    "ISO 9001:2015",
    "1st Semester, SY 2025 - 2026",
    "Course Code: ITEC 321",
    "Course Title: Web Systems and Technologies 3",
    "Credit Units: 3",
  ].join("\n"));
  assert.equal(identity.courseCode, "ITEC 321");
  assert.equal(identity.title, "Web Systems and Technologies 3");
  assert.equal(identity.units, 3);

  const missing = extractDocumentCourseIdentity("Course Title: Independent Study\nCredit Units: 2");
  assert.equal(missing.courseCode, "");
  assert.equal(missing.title, "Independent Study");
});

// --- analyzeImportedFile with counting stubs ---------------------------------

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const { ROLES } = require(path.resolve(__dirname, "..", "src", "shared", "constants", "roles"));
const servicePath = path.resolve(__dirname, "..", "src", "modules", "syllabus", "services", "syllabus-import.service.js");
const PC = { id: "pc-1", role: ROLES.PC };

let stubSections = [];
const aiCalls = { map: 0, sdg: 0, selections: 0 };

function makeStub() {
  const coursesByCode = new Map();
  const coursesById = new Map();
  const programs = new Map([["p1", "BSIT"]]);
  const placementsByCourse = new Map();
  const available = [];
  const calls = { availableQueries: 0 };
  let assignedPlacement = { courseId: "c1" };

  function seedCourse(course) {
    coursesByCode.set(course.courseCode.toLowerCase(), course);
    coursesById.set(course.id, course);
    if (course.programId) {
      placementsByCourse.set(course.id, [{ programId: course.programId, programName: programs.get(course.programId) || "" }]);
    }
  }

  const prisma = {
    template: {
      findFirst: async () => ({ id: "tpl-1", structure: { variables: [], loops: [] }, lockedFields: {} }),
    },
    courses: {
      findFirst: async ({ where }) => {
        const course = coursesByCode.get(where.courseCode.equals.toLowerCase());
        return course ? { id: course.id, courseCode: course.courseCode } : null;
      },
      findUnique: async ({ where }) => {
        const course = coursesById.get(where.id);
        return course ? { courseCode: course.courseCode, title: course.title, units: course.units } : null;
      },
    },
    program: {
      findMany: async () => [...programs.entries()].map(([id, name]) => ({ id, name })),
      findUnique: async ({ where }) => (programs.has(where.id) ? { id: where.id } : null),
    },
    programCourse: {
      findMany: async (args) => {
        if (args.where && args.where.courseId) {
          return (placementsByCourse.get(args.where.courseId) || []).map((p) => ({
            programId: p.programId,
            program: { name: p.programName },
          }));
        }
        calls.availableQueries += 1;
        return available;
      },
      findFirst: async () => assignedPlacement,
      findUnique: async ({ where }) => {
        const { programId, courseId } = where.programId_courseId;
        const placed = (placementsByCourse.get(courseId) || []).some((p) => p.programId === programId);
        return placed
          ? {
              semester: "1st Semester",
              yearLevel: "1",
              courseDescription: "",
              prerequisites: "",
              instructors: [],
              program: { id: programId, name: programs.get(programId) || "" },
            }
          : null;
      },
    },
    syllabus: { findFirst: async () => null },
  };

  return {
    prisma,
    seedCourse,
    available,
    calls,
    setAssignedPlacement: (placement) => {
      assignedPlacement = placement;
    },
  };
}

function seedCache(resolved, exportsObj) {
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports: exportsObj };
}

function freshService() {
  const modulesDir = path.resolve(__dirname, "..", "src", "modules");
  for (const id of Object.keys(require.cache)) {
    if (id.startsWith(modulesDir)) delete require.cache[id];
  }
  delete require.cache[
    require.resolve(path.resolve(__dirname, "..", "src", "shared", "lib", "program-scope.js"))
  ];
  seedCache(require.resolve(path.resolve(__dirname, "..", "src", "modules", "settings", "index.js")), {
    getSettings: async () => ({ defaultTemplateId: "tpl-1", semester: "1st Semester", academicYear: "2026-2027" }),
    hasManagedFields: () => false,
    assertSyllabusWindowOpen: async () => {},
    creationContext: async () => ({}),
  });
  seedCache(require.resolve(path.resolve(__dirname, "..", "src", "modules", "syllabus", "import", "mapper.js")), {
    mapImportedTextToContents: async () => {
      aiCalls.map += 1;
      return { contents: {}, unmapped: [] };
    },
    computeImportStats: () => ({}),
    applyStoredDefaultsToContents: (contents) => contents,
    sanitizeMapped: async (contents) => contents,
    collectDocLoopRows: () => null,
    stripDocLoopRows: (contents) => contents,
  });
  seedCache(require.resolve(path.resolve(__dirname, "..", "src", "modules", "syllabus", "import", "extractor.js")), {
    extractImportedSections: async () => stubSections,
    serializeSectionsForLlm: (sections) => sections.map((s) => s.fullText || "").join("\n"),
    buildImportSourceBlocks: () => [],
  });
  seedCache(require.resolve(path.resolve(__dirname, "..", "src", "modules", "syllabus", "import", "selections.js")), {
    collectImportedSelectionEvidence: async () => {
      aiCalls.selections += 1;
      return { version: 2, outcomeRows: [] };
    },
    resolveImportedSelections: async () => ({ selectedProgramOutcomeIds: [], choiceSelections: {}, warnings: [] }),
  });
  seedCache(require.resolve(path.resolve(__dirname, "..", "src", "modules", "sdg", "index.js")), {
    mapDocumentSdgs: async (contents) => {
      aiCalls.sdg += 1;
      return { contents, issues: [], courseIds: [] };
    },
  });
  return require(servicePath);
}

function withStub(stub, fn) {
  const original = dbModule.prisma;
  dbModule.prisma = stub.prisma;
  aiCalls.map = 0;
  aiCalls.sdg = 0;
  aiCalls.selections = 0;
  return Promise.resolve(fn()).finally(() => {
    dbModule.prisma = original;
  });
}

function assertNoAiCalls() {
  assert.equal(aiCalls.map, 0, "mapImportedTextToContents must not run before a course decision");
  assert.equal(aiCalls.sdg, 0, "SDG mapping must not run before a course decision");
  assert.equal(aiCalls.selections, 0, "selection evidence must not run before a course decision");
}

function assertDecisionShape(result) {
  assert.equal(result.requiresCourseDecision, true);
  assert.equal(result.contents, null);
  assert.equal(result.stats, null);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.unmapped, []);
  assert.equal(result.docPOs, null);
}

const fakeFile = () => ({
  originalname: "syllabus.docx",
  mimetype: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  buffer: Buffer.from("fake docx bytes"),
});

const sectionWith = (fullText) => [{ type: "paragraph", fullText }];

test("analyze: unknown document code returns not_found decision with zero AI calls", async () => {
  const stub = makeStub();
  stub.available.push({
    courseId: "c-other",
    programId: "p1",
    semester: "1st Semester",
    course: { courseCode: "ITA 315", title: "Methods of Research" },
    program: { name: "BSIT" },
  });
  stubSections = sectionWith("Course Code: ITEC 321\nCourse Title: Web Systems and Technologies 3\nCredit Units: 3");

  await withStub(stub, async () => {
    const { analyzeImportedFile } = freshService();
    const result = await analyzeImportedFile({ file: fakeFile(), body: {}, user: PC });

    assertDecisionShape(result);
    assert.equal(result.courseNotFound, true);
    assert.equal(result.courseCodeMissing, false);
    assert.equal(result.courseMismatch, false);
    assert.equal(result.detectedCourse.courseCode, "ITEC 321");
    assert.equal(result.availableCourses.length, 1);
    assert.equal(result.availableCourses[0].code, "ITA 315");
    assert.equal(stub.calls.availableQueries, 1, "availableCourses is queried on the decision path");
    assertNoAiCalls();
  });
});

test("analyze: unreadable document code returns missing_code decision with zero AI calls", async () => {
  const stub = makeStub();
  stubSections = sectionWith("Course Title: Independent Study\nCredit Units: 3");

  await withStub(stub, async () => {
    const { analyzeImportedFile } = freshService();
    const result = await analyzeImportedFile({ file: fakeFile(), body: {}, user: PC });

    assertDecisionShape(result);
    assert.equal(result.courseCodeMissing, true);
    assert.equal(result.courseNotFound, false);
    assert.equal(result.detectedCourse.courseCode, "");
    assert.equal(result.detectedCourse.title, "Independent Study");
    assertNoAiCalls();
  });
});

test("analyze: selected-course mismatch returns mismatch decision with zero AI calls", async () => {
  const stub = makeStub();
  stub.seedCourse({ id: "c-ita", courseCode: "ITA 315", title: "Methods of Research", units: 3, programId: "p1" });
  stubSections = sectionWith("Course Code: ITEC 321\nCourse Title: Web Systems 3");

  await withStub(stub, async () => {
    const { analyzeImportedFile } = freshService();
    const result = await analyzeImportedFile({
      file: fakeFile(),
      body: { courseId: "c-ita", programId: "p1" },
      user: PC,
    });

    assertDecisionShape(result);
    assert.equal(result.courseMismatch, true);
    assert.equal(result.courseNotFound, false);
    assert.equal(result.detectedCourse.courseCode, "ITEC 321");
    assert.deepEqual(result.selectedCourse, {
      courseId: "c-ita",
      programId: "p1",
      courseCode: "ITA 315",
      title: "Methods of Research",
    });
    assertNoAiCalls();
  });
});

test("analyze: normalized code match proceeds to mapping", async () => {
  const stub = makeStub();
  stub.seedCourse({ id: "c-itec", courseCode: "ITEC321", title: "Web Systems 3", units: 3, programId: "p1" });
  stubSections = sectionWith("Course Code: ITEC 321\nCourse Title: Web Systems 3");

  await withStub(stub, async () => {
    const { analyzeImportedFile } = freshService();
    const result = await analyzeImportedFile({
      file: fakeFile(),
      body: { courseId: "c-itec", programId: "p1" },
      user: PC,
    });

    assert.equal(result.requiresCourseDecision, false);
    assert.equal(result.courseMismatch, false);
    assert.notEqual(result.contents, null);
    assert.equal(aiCalls.map, 1);
    assert.equal(stub.calls.availableQueries, 0, "availableCourses is not queried when mapping proceeds");
  });
});

test("analyze: allowCourseOverride proceeds to mapping only as an explicit opt-in", async () => {
  const stub = makeStub();
  stub.seedCourse({ id: "c-ita", courseCode: "ITA 315", title: "Methods of Research", units: 3, programId: "p1" });
  stubSections = sectionWith("Course Code: ITEC 321\nCourse Title: Web Systems 3");

  await withStub(stub, async () => {
    const { analyzeImportedFile } = freshService();
    const result = await analyzeImportedFile({
      file: fakeFile(),
      body: { courseId: "c-ita", programId: "p1", allowCourseOverride: "true" },
      user: PC,
    });

    assert.equal(result.requiresCourseDecision, false);
    assert.equal(result.courseMismatch, false);
    assert.equal(result.courseId, "c-ita");
    assert.equal(result.programId, "p1");
    assert.equal(aiCalls.map, 1);
    assert.equal(aiCalls.sdg, 1);
    assert.equal(aiCalls.selections, 1);
    assert.equal(stub.calls.availableQueries, 0);
  });
});

test("analyze: override does not bypass course or program existence", async () => {
  const stub = makeStub();
  stub.seedCourse({ id: "c-ita", courseCode: "ITA 315", title: "Methods of Research", units: 3, programId: "p1" });
  stubSections = sectionWith("Course Code: ITEC 321\nCourse Title: Web Systems 3");

  await withStub(stub, async () => {
    const { analyzeImportedFile } = freshService();

    await assert.rejects(
      analyzeImportedFile({
        file: fakeFile(),
        body: { courseId: "missing-course", programId: "p1", allowCourseOverride: "true" },
        user: PC,
      }),
      (err) => err.status === 404 && /Course not found\./.test(err.message),
    );
    await assert.rejects(
      analyzeImportedFile({
        file: fakeFile(),
        body: { courseId: "c-ita", programId: "missing-program", allowCourseOverride: "true" },
        user: PC,
      }),
      (err) => err.status === 404 && /Program not found\./.test(err.message),
    );
    assertNoAiCalls();
  });
});

test("analyze: override does not bypass instructor assignment", async () => {
  const stub = makeStub();
  stub.seedCourse({ id: "c-ita", courseCode: "ITA 315", title: "Methods of Research", units: 3, programId: "p1" });
  stub.setAssignedPlacement(null);
  stubSections = sectionWith("Course Code: ITEC 321\nCourse Title: Web Systems 3");
  const instructor = { id: "inst-9", role: ROLES.INSTRUCTOR };

  await withStub(stub, async () => {
    const { analyzeImportedFile } = freshService();
    await assert.rejects(
      analyzeImportedFile({
        file: fakeFile(),
        body: { courseId: "c-ita", programId: "p1", allowCourseOverride: "true" },
        user: instructor,
      }),
      (err) => err.status === 403 && /not assigned to this course/.test(err.message),
    );
    assertNoAiCalls();
  });
});

test("analyze reports the real backend stage order", async () => {
  const stub = makeStub();
  stub.seedCourse({ id: "c-itec", courseCode: "ITEC321", title: "Web Systems 3", units: 3, programId: "p1" });
  stubSections = sectionWith("Course Code: ITEC 321\nCourse Title: Web Systems 3");

  await withStub(stub, async () => {
    const { analyzeImportedFile } = freshService();
    const progress = [];
    await analyzeImportedFile({
      file: fakeFile(),
      body: { courseId: "c-itec", programId: "p1" },
      user: PC,
      onProgress: (state) => progress.push(state),
    });

    assert.deepEqual(
      progress.map((state) => state.current),
      [
        "Validating document",
        "Extracting sections and tables",
        "Checking course details",
        "Mapping content to template",
        "Synchronizing course metadata",
      ],
    );
    assert.deepEqual(progress.at(-1).done, [
      "Validating document",
      "Extracting sections and tables",
      "Checking course details",
      "Mapping content to template",
    ]);
    assert.equal(progress.at(-1).steps.length, 7);
  });
});
