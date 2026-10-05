"use strict";

// Course/curriculum PC approval. Run: node --test tests/course-approval.test.js
//
// The workflow has three rules, and each one is easy to break silently:
//
// 1. Origin. Only an instructor's creation waits for review; a PC, dean staff
//    or admin creation is approved on sight, because those roles are the
//    approvers. The author id rides along — withdrawal and the approval
//    notification both need it.
// 2. Read scoping. A teacher sees APPROVED rows plus their own PENDING drafts
//    (so they can still edit or withdraw them), nobody else's drafts. This is
//    an author filter on top of the program scope, never a replacement of it.
// 3. First-wins approval. The guarded `updateMany` on `{id, status: PENDING}`
//    is the idempotence check: two chairs clicking at once produce exactly one
//    transition, and only the caller that flipped the row gets `approved: true`
//    back, so the creator is notified once.
//
// Stubs follow course-list-query.test.js: `dbModule.prisma` is swapped and the
// service (plus program-scope, which destructures `prisma` at require time) is
// re-required fresh. The createDraft test also seeds a fake settings module
// into `require.cache`, because the window check that precedes the status gate
// would otherwise read the real Settings row.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const { ROLES } = require(path.resolve(__dirname, "..", "src", "shared", "constants", "roles"));
const coursesQuery = require(path.resolve(__dirname, "..", "src", "modules", "courses", "courses.query.js"));
const curriculumQuery = require(path.resolve(__dirname, "..", "src", "modules", "courses", "curriculum.query.js"));

const BSIT = "program-bsit";
const TEACHER = { id: "teacher-1", role: ROLES.INSTRUCTOR };
const ADMIN = { id: "admin-1", role: ROLES.ADMIN };
const CHAIR = { id: "pc-bsit", role: ROLES.PC };
const STAFF = { id: "staff-1", role: ROLES.STAFF };

const COURSES_SERVICE = ["src", "modules", "courses", "courses.service.js"];
const CURRICULUM_SERVICE = ["src", "modules", "courses", "curriculum.service.js"];
const SYLLABUS_SERVICE = ["src", "modules", "syllabus", "syllabus.service.js"];

function makeStub({
  programId = null,
  courseRow = null,
  curriculumRow = null,
  updateManyCount = 1,
  placements = [],
  placementRow = null,
} = {}) {
  const calls = {
    courseQueries: [],
    courseCounts: [],
    courseCreates: [],
    courseUpdateManies: [],
    courseDeletes: [],
    curriculumCourseCreates: [],
    curriculumQueries: [],
    curriculumCounts: [],
    curriculumCreates: [],
    curriculumUpdateManies: [],
    curriculumDeletes: [],
  };
  const rows = { courses: [], curricula: [] };

  function page(rowsIn, args) {
    const skip = args.skip ?? 0;
    return rowsIn.slice(skip, args.take === undefined ? undefined : skip + args.take);
  }

  const prisma = {
    // curriculum.service writes run inside a transaction callback; invoking it
    // with the stub itself is enough for these tests.
    $transaction: async (callback) => callback(prisma),
    user: {
      findUnique: async () => ({ programId }),
    },
    courses: {
      findMany: async (args) => {
        calls.courseQueries.push(args);
        return page(rows.courses, args);
      },
      count: async (args) => {
        calls.courseCounts.push(args);
        return rows.courses.length;
      },
      // No duplicate course code in any test below.
      findFirst: async () => null,
      create: async (args) => {
        calls.courseCreates.push(args);
        return { id: "course-new", ...args.data };
      },
      findUnique: async () => courseRow,
      updateMany: async (args) => {
        calls.courseUpdateManies.push(args);
        return { count: updateManyCount };
      },
      delete: async (args) => {
        calls.courseDeletes.push(args);
        return { id: args.where.id };
      },
    },
    curriculumCourse: {
      create: async (args) => {
        calls.curriculumCourseCreates.push(args);
        return { id: "placement-new", ...args.data };
      },
      findMany: async () => placements,
      count: async () => 0,
      findUnique: async () => placementRow,
    },
    curriculum: {
      findMany: async (args) => {
        calls.curriculumQueries.push(args);
        return page(rows.curricula, args);
      },
      count: async (args) => {
        calls.curriculumCounts.push(args);
        return rows.curricula.length;
      },
      findUnique: async () => curriculumRow,
      create: async (args) => {
        calls.curriculumCreates.push(args);
        return { id: "curriculum-new", ...args.data };
      },
      updateMany: async (args) => {
        calls.curriculumUpdateManies.push(args);
        return { count: updateManyCount };
      },
      delete: async (args) => {
        calls.curriculumDeletes.push(args);
        return { id: args.where.id };
      },
    },
    syllabus: {
      findFirst: async () => null,
    },
    template: {
      findFirst: async () => ({ id: "tpl-1", structure: { sections: [] }, lockedFields: [] }),
    },
  };

  return { prisma, calls, rows };
}

function withStub(stub, fn) {
  const original = dbModule.prisma;
  dbModule.prisma = stub.prisma;
  return Promise.resolve(fn()).finally(() => {
    dbModule.prisma = original;
  });
}

function fresh(relativeParts) {
  const target = path.resolve(__dirname, "..", ...relativeParts);
  delete require.cache[require.resolve(target)];
  delete require.cache[
    require.resolve(path.resolve(__dirname, "..", "src", "shared", "lib", "program-scope.js"))
  ];
  return require(target);
}

// --- the review-status filter --------------------------------------------------

test("the status chip filter reaches both catalogs and invented values are dropped", () => {
  assert.deepEqual(coursesQuery.buildCourseFilters({ status: "PENDING" }), [{ status: "PENDING" }]);
  assert.deepEqual(coursesQuery.buildCourseFilters({ status: "APPROVED" }), [{ status: "APPROVED" }]);
  assert.deepEqual(coursesQuery.buildCourseFilters({ status: "REJECTED" }), []);
  assert.deepEqual(coursesQuery.buildCourseFilters({}), []);
  const withSearch = coursesQuery.buildCourseFilters({ q: "intro", status: "PENDING" });
  assert.equal(withSearch.length, 2, "status is a sibling of the search term");
  assert.deepEqual(withSearch[1], { status: "PENDING" });

  assert.deepEqual(curriculumQuery.buildCurriculumFilters({ status: "PENDING" }), [{ status: "PENDING" }]);
  assert.deepEqual(curriculumQuery.buildCurriculumFilters({ q: "bsit", status: "maybe" }), [
    { name: { contains: "bsit", mode: "insensitive" } },
  ]);
});

// --- origin: who starts pending --------------------------------------------------

test("an instructor course creation starts PENDING with the author recorded", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.createCourse(
      { courseCode: "CS-NEW", title: "New Course", units: 3, curriculumEntries: [] },
      TEACHER,
    );

    const created = stub.calls.courseCreates[0].data;
    assert.equal(created.status, "PENDING");
    assert.equal(created.createdById, TEACHER.id);
  });
});

test("approver course creations are approved on sight", async () => {
  for (const actor of [CHAIR, ADMIN, STAFF]) {
    const stub = makeStub({ programId: BSIT });

    await withStub(stub, async () => {
      const service = fresh(COURSES_SERVICE);
      await service.createCourse(
        { courseCode: "CS-NEW", title: "New Course", units: 3, curriculumEntries: [] },
        actor,
      );

      const created = stub.calls.courseCreates[0].data;
      assert.equal(created.status, "APPROVED", `${actor.role} creations skip review`);
      assert.equal(created.createdById, actor.id);
    });
  }
});

test("an instructor curriculum creation starts PENDING, a chair's is approved", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await service.createCurriculum({ name: "BSIT Core", programId: BSIT, courses: [] }, TEACHER);

    const created = stub.calls.curriculumCreates[0].data;
    assert.equal(created.status, "PENDING");
    assert.equal(created.createdById, TEACHER.id);
  });

  const approver = makeStub({ programId: BSIT });
  await withStub(approver, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await service.createCurriculum({ name: "BSIT Core", programId: BSIT, courses: [] }, CHAIR);

    assert.equal(approver.calls.curriculumCreates[0].data.status, "APPROVED");
  });
});

// --- read scoping ------------------------------------------------------------------

const AUTHOR_OR = (id) => ({ OR: [{ status: "APPROVED" }, { createdById: id }] });

test("the instructor course list admits approved rows plus their own drafts", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCourses({ actor: TEACHER, query: {} });

    const { where, select } = stub.calls.courseQueries[0];
    assert.equal(select.status, true, "the catalog rows carry the review fields");
    assert.equal(select.createdById, true);
    assert.deepEqual(
      where.AND.find((filter) => filter.OR),
      AUTHOR_OR(TEACHER.id),
      "the author rule rides in the sibling AND array, next to the scope",
    );
  });
});

test("a chair or admin course list carries no author filter", async () => {
  for (const actor of [CHAIR, ADMIN]) {
    const stub = makeStub({ programId: BSIT });

    await withStub(stub, async () => {
      const service = fresh(COURSES_SERVICE);
      await service.findCourses({ actor, query: {} });

      const { where } = stub.calls.courseQueries[0];
      assert.equal(where.AND, undefined, "no user filters means the scope object stays bare");
      assert.equal(where.OR, undefined);
    });
  }
});

test("the instructor curriculum list admits approved rows plus their own drafts", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await service.listCurricula(TEACHER, {});

    const { where, select } = stub.calls.curriculumQueries[0];
    assert.equal(select.status, true);
    assert.equal(select.createdById, true);
    assert.deepEqual(where.AND.find((filter) => filter.OR), AUTHOR_OR(TEACHER.id));
  });
});

test("a chair or admin curriculum list carries no author filter", async () => {
  for (const actor of [CHAIR, ADMIN]) {
    const stub = makeStub({ programId: BSIT });

    await withStub(stub, async () => {
      const service = fresh(CURRICULUM_SERVICE);
      await service.listCurricula(actor, {});

      const { where } = stub.calls.curriculumQueries[0];
      assert.equal(where.AND, undefined);
      assert.equal(where.OR, undefined);
    });
  }
});

test("the instructor course lookup offers only approved courses", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCoursesAsLookup({ instructorId: TEACHER.id });

    assert.equal(stub.calls.courseQueries[0].where.status, "APPROVED");
  });
});

// --- approve: first-wins transition --------------------------------------------------

test("approveCourse flips the guarded update and reports the transition once", async () => {
  const pending = { id: "course-1", status: "PENDING", createdById: TEACHER.id };
  const stub = makeStub({ courseRow: pending, updateManyCount: 1 });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    const result = await service.approveCourse({ courseId: "course-1" });

    assert.equal(result.approved, true);
    assert.equal(result.course, pending);
    const update = stub.calls.courseUpdateManies[0];
    assert.deepEqual(update.where, { id: "course-1", status: "PENDING" });
    assert.deepEqual(update.data, { status: "APPROVED" });
  });
});

test("a second chair's approveCourse click flips nothing and claims no notification", async () => {
  const pending = { id: "course-1", status: "PENDING", createdById: TEACHER.id };
  const stub = makeStub({ courseRow: pending, updateManyCount: 0 });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    const result = await service.approveCourse({ courseId: "course-1" });

    assert.equal(result.approved, false, "count !== 1 is the already-approved signal");
  });
});

test("approveCourse on an unknown id is a 404 before any write", async () => {
  const stub = makeStub({ courseRow: null });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await assert.rejects(
      () => service.approveCourse({ courseId: "ghost" }),
      (err) => err.status === 404,
    );
    assert.equal(stub.calls.courseUpdateManies.length, 0);
  });
});

test("approveCurriculum mirrors the course rule: flip once, second click no-ops", async () => {
  const pending = { id: "curr-1", status: "PENDING", createdById: TEACHER.id, programId: BSIT };
  const stub = makeStub({ curriculumRow: pending, updateManyCount: 1 });

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    const result = await service.approveCurriculum({ curriculumId: "curr-1" });

    assert.equal(result.approved, true);
    const update = stub.calls.curriculumUpdateManies[0];
    assert.deepEqual(update.where, { id: "curr-1", status: "PENDING" });
    assert.deepEqual(update.data, { status: "APPROVED" });
  });

  const late = makeStub({ curriculumRow: pending, updateManyCount: 0 });
  await withStub(late, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    const result = await service.approveCurriculum({ curriculumId: "curr-1" });

    assert.equal(result.approved, false);
  });

  const missing = makeStub({ curriculumRow: null });
  await withStub(missing, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await assert.rejects(
      () => service.approveCurriculum({ curriculumId: "ghost" }),
      (err) => err.status === 404,
    );
    assert.equal(missing.calls.curriculumUpdateManies.length, 0);
  });
});

// --- withdrawal: the author may delete their own pending draft -------------------------

test("the author may withdraw their own pending course", async () => {
  const stub = makeStub({
    courseRow: { id: "course-1", status: "PENDING", createdById: TEACHER.id },
  });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.deleteCourse({ courseId: "course-1", actor: TEACHER });

    assert.deepEqual(stub.calls.courseDeletes[0], { where: { id: "course-1" } });
  });
});

test("an approved course escapes its instructor-author", async () => {
  const stub = makeStub({
    courseRow: { id: "course-1", status: "APPROVED", createdById: TEACHER.id },
  });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await assert.rejects(
      () => service.deleteCourse({ courseId: "course-1", actor: TEACHER }),
      (err) => err.status === 403,
    );
    assert.equal(stub.calls.courseDeletes.length, 0);
  });
});

test("the author may withdraw their own pending curriculum, but nothing else", async () => {
  const stub = makeStub({
    curriculumRow: { id: "curr-1", status: "PENDING", createdById: TEACHER.id, programId: BSIT },
  });

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await service.deleteCurriculum("curr-1", TEACHER);

    assert.deepEqual(stub.calls.curriculumDeletes[0], { where: { id: "curr-1" } });
  });

  // The route opened to INSTRUCTOR must not leak past the draft case: teachers
  // are unscoped in the program check, so without the gate in deleteCurriculum
  // they would reach the join-count delete of any empty curriculum.
  const approved = makeStub({
    curriculumRow: { id: "curr-2", status: "APPROVED", createdById: TEACHER.id, programId: BSIT },
  });

  await withStub(approved, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await assert.rejects(
      () => service.deleteCurriculum("curr-2", TEACHER),
      (err) => err.status === 403,
    );
    assert.equal(approved.calls.curriculumDeletes.length, 0);
  });
});

// --- the createDraft gate ----------------------------------------------------------------

const SYLLABUS_PAYLOAD = {
  templateId: "tpl-1",
  courseId: "course-1",
  curriculumId: "curr-1",
  academicYear: "2025-2026",
};

async function withFakeSettingsWindow(run) {
  const settingsBarrel = require.resolve(path.resolve(__dirname, "..", "src", "modules", "settings"));
  const previous = require.cache[settingsBarrel];
  require.cache[settingsBarrel] = {
    id: settingsBarrel,
    filename: settingsBarrel,
    loaded: true,
    exports: {
      assertSyllabusWindowOpen: async () => {},
      getSettings: async () => ({ academicYear: "2025-2026", semester: "1st Semester", termWeeks: 18 }),
    },
  };
  try {
    return await run();
  } finally {
    delete require.cache[settingsBarrel];
    delete require.cache[require.resolve(path.resolve(__dirname, "..", ...SYLLABUS_SERVICE))];
    if (previous) require.cache[settingsBarrel] = previous;
  }
}

test("createDraft refuses a syllabus for a course still pending approval", async () => {
  const stub = makeStub({
    courseRow: { courseCode: "CS-NEW", title: "New Course", units: 3, status: "PENDING", classes: [] },
  });

  await withFakeSettingsWindow(() =>
    withStub(stub, async () => {
      const service = fresh(SYLLABUS_SERVICE);
      await assert.rejects(
        () => service.createDraft(SYLLABUS_PAYLOAD, { actor: TEACHER, creatorId: TEACHER.id }),
        (err) => err.status === 400 && /pending PC approval/.test(err.message),
      );
    }),
  );
});

test("an approved course passes the gate and reaches the placement check", async () => {
  const stub = makeStub({
    courseRow: { courseCode: "CS-NEW", title: "New Course", units: 3, status: "APPROVED", classes: [] },
    placementRow: null,
  });

  await withFakeSettingsWindow(() =>
    withStub(stub, async () => {
      const service = fresh(SYLLABUS_SERVICE);
      await assert.rejects(
        () => service.createDraft(SYLLABUS_PAYLOAD, { actor: TEACHER, creatorId: TEACHER.id }),
        (err) =>
          err.status === 400 &&
          /not placed in the selected curriculum/.test(err.message),
        "a different rejection proves the status gate let the row through",
      );
    }),
  );
});
