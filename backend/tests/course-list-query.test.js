"use strict";

// Server-side search, filter, sort and pagination for the course and program-plan
// catalogs. Run: node --test tests/course-list-query.test.js
//
// Both catalogs page in the database, but both endpoints keep answering the
// way they always did when no `page` arrives — `/v1/program-plans` feeds the
// syllabus create page, the syllabi list and the courses filter Select.
//
// The course list is the chair's program catalog: rows are scoped through
// ProgramCourseCatalog membership, so a course stays after its placement is
// deleted. The placements nested inside a row are scoped to the same program.
// Pickers read the same membership through findCourseOptions, so a course
// whose placement was removed is still selectable; admin keeps the full catalog.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const { ROLES } = require(path.resolve(__dirname, "..", "src", "shared", "constants", "roles"));
const coursesQuery = require(path.resolve(__dirname, "..", "src", "modules", "courses", "courses.query.js"));
const programPlanQuery = require(path.resolve(__dirname, "..", "src", "modules", "courses", "program-plan.query.js"));

const BSIT = "program-bsit";
const TEACHER = { id: "teacher-1", role: ROLES.INSTRUCTOR };
const ADMIN = { id: "admin-1", role: ROLES.ADMIN };
const CHAIR = { id: "pc-bsit", role: ROLES.PC };

const COURSES_SERVICE = ["src", "modules", "courses", "courses.service.js"];
const PROGRAM_PLAN_SERVICE = ["src", "modules", "courses", "program-plan.service.js"];

function makeStub({ programId = null } = {}) {
  const calls = {
    courseQueries: [],
    courseCounts: [],
    programQueries: [],
    programCounts: [],
  };
  const rows = { courses: [], programs: [] };

  function page(rowsIn, args) {
    const skip = args.skip ?? 0;
    return rowsIn.slice(skip, args.take === undefined ? undefined : skip + args.take);
  }

  const prisma = {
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
    },
    program: {
      findMany: async (args) => {
        calls.programQueries.push(args);
        return page(rows.programs, args);
      },
      count: async (args) => {
        calls.programCounts.push(args);
        return rows.programs.length;
      },
    },
    syllabus: {
      findMany: async () => [],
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

// --- the course query builder -------------------------------------------------

test("an empty query adds no filter, so the program scope stays untouched", () => {
  assert.deepEqual(coursesQuery.buildCourseFilters({}), []);
  assert.deepEqual(coursesQuery.buildCourseFilters({ q: "   " }), []);
});

test("a search term matches the code or the title without case", () => {
  assert.deepEqual(coursesQuery.buildCourseFilters({ q: " intro " }), [
    {
      OR: [
        { courseCode: { contains: "intro", mode: "insensitive" } },
        { title: { contains: "intro", mode: "insensitive" } },
      ],
    },
  ]);
});

test("the program and my-courses filters both stay inside programCourses.some", () => {
  assert.deepEqual(coursesQuery.buildCourseFilters({ programId: BSIT }), [
    { programCourses: { some: { programId: BSIT } } },
  ]);
  // A course seated in several programs must still lose the sibling placements,
  // so the roster condition nests inside the same `some` the scope uses.
  assert.deepEqual(coursesQuery.buildCourseFilters({ instructorId: TEACHER.id }), [
    { programCourses: { some: { instructors: { some: { id: TEACHER.id } } } } },
  ]);
});

test("an unknown sort key is refused rather than passed to Prisma", () => {
  assert.deepEqual(coursesQuery.parseSort("title:desc"), { column: "title", direction: "desc" });
  assert.deepEqual(coursesQuery.parseSort("courseCode"), {
    column: "courseCode",
    direction: "asc",
  });
  for (const attempt of ["", undefined, null, "id:asc", "passwordHash"]) {
    assert.equal(coursesQuery.parseSort(attempt), null, `${attempt} is not a catalog column`);
  }
});

test("page and pageSize are clamped before they become skip and take", () => {
  assert.deepEqual(coursesQuery.clampPage({ page: "3", pageSize: "9" }), { skip: 18, limit: 9 });
  assert.deepEqual(coursesQuery.clampPage({ page: "0", pageSize: "9999" }), { skip: 0, limit: 100 });
  assert.deepEqual(coursesQuery.clampPage({ page: "x", pageSize: "y" }), { skip: 0, limit: 10 });
});

// --- the course list ----------------------------------------------------------

async function firstCourseQuery(stub, actor, query) {
  const service = fresh(COURSES_SERVICE);
  const result = await service.findCourses({ actor, query });
  return { query: stub.calls.courseQueries[0], result };
}

test("a course request with no page answers as a bare array", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    stub.rows.courses = [{ id: "c1" }, { id: "c2" }];
    const { query, result } = await firstCourseQuery(stub, TEACHER, {});

    assert.ok(Array.isArray(result), "the existing consumers read an array");
    assert.equal(result.length, 2);
    assert.equal(query.skip, undefined);
    assert.equal(query.take, undefined);
    assert.equal(stub.calls.courseCounts.length, 0, "a passthrough runs one query");
  });
});

test("a paged course request answers with the page, its total and the tile count", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    stub.rows.courses = Array.from({ length: 12 }, (_, index) => ({ id: `c${index}` }));
    const { query, result } = await firstCourseQuery(stub, TEACHER, { page: "2", pageSize: "5" });

    assert.equal(query.skip, 5);
    assert.equal(query.take, 5);
    assert.deepEqual(query.orderBy, { courseCode: "asc" }, "the default order is the code");
    assert.equal(result.courses.length, 5);
    assert.deepEqual(
      { total: result.total, page: result.page, pageSize: result.pageSize },
      { total: 12, page: 2, pageSize: 5 },
    );
    assert.equal(typeof result.stats.unassigned, "number");
  });
});

test("the unassigned tile counts inside the caller's scope", async () => {
  const stub = makeStub({ programId: BSIT });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCourses({ actor: CHAIR, query: { page: "1", pageSize: "9" } });

    const inOwnProgram = { programId: { in: [BSIT] } };
    const placementless = stub.calls.courseCounts[1];
    assert.deepEqual(placementless.where, {
      AND: [
        { programCatalog: { some: inOwnProgram } },
        { programCourses: { none: inOwnProgram } },
      ],
    });
  });
});

test("mine=1 adds the roster filter and mine=0 does not", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    const mine = { programCourses: { some: { instructors: { some: { id: TEACHER.id } } } } };

    const on = await service.findCourses({ actor: TEACHER, query: { mine: "1", page: "1" } });
    assert.ok(on.courses);
    assert.deepEqual(stub.calls.courseQueries[0].where.AND[1], mine);

    await service.findCourses({ actor: TEACHER, query: { mine: "0", page: "1" } });
    assert.deepEqual(stub.calls.courseQueries[1].where, {}, "off means no extra condition");
  });
});

test("a chair's paged list keeps the program filter on the rows and the placements", async () => {
  const stub = makeStub({ programId: BSIT });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCourses({ actor: CHAIR, query: { q: "intro", page: "1", pageSize: "9" } });

    const inOwnProgram = { programId: { in: [BSIT] } };
    const { where, select } = stub.calls.courseQueries[0];
    assert.deepEqual(where.AND[0], { programCatalog: { some: inOwnProgram } });
    assert.deepEqual(where.AND[1].OR[1].title, { contains: "intro", mode: "insensitive" });
    assert.deepEqual(select.programCourses.where, inOwnProgram, "sibling placements stay off the row");
  });
});

test("the course options list returns scalars only", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCourseOptions({ actor: ADMIN });

    const query = stub.calls.courseQueries[0];
    assert.deepEqual(query.select, {
      id: true,
      courseCode: true,
      title: true,
      siasCourseCode: true,
    });
    assert.deepEqual(query.orderBy, { courseCode: "asc" });
    assert.deepEqual(query.where, {}, "admin reads the whole catalog");
  });
});

test("a chair's course options are their program catalog", async () => {
  const stub = makeStub({ programId: BSIT });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCourseOptions({ actor: CHAIR });

    const query = stub.calls.courseQueries[0];
    assert.deepEqual(query.where, {
      programCatalog: {
        some: { programId: { in: [BSIT] } },
      },
    });
  });
});

// --- the program-plan query builder -------------------------------------------

test("a plan sort uses the placement count or falls back", () => {
  assert.deepEqual(programPlanQuery.parseSort("name:desc"), { name: "desc" });
  assert.deepEqual(programPlanQuery.parseSort("coursesMapped:desc"), {
    programCourses: { _count: "desc" },
  });
  assert.deepEqual(programPlanQuery.parseSort("id:asc"), { name: "asc" });
  assert.deepEqual(programPlanQuery.parseSort(undefined), { name: "asc" });
});

test("a plan search and program filter cannot overwrite the scope filter", () => {
  assert.deepEqual(programPlanQuery.buildProgramPlanFilters({ q: " bsit ", programId: BSIT }), [
    { name: { contains: "bsit", mode: "insensitive" } },
    { id: BSIT },
  ]);
  assert.deepEqual(programPlanQuery.buildProgramPlanFilters({}), []);
});

// --- the program-plan list ----------------------------------------------------

async function firstProgramPlanQuery(stub, actor, query) {
  const service = fresh(PROGRAM_PLAN_SERVICE);
  const result = await service.listProgramPlans(actor, query);
  return { query: stub.calls.programQueries[0], result };
}

test("a plan request with no page answers as a bare array", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    stub.rows.programs = [{ id: BSIT, name: "Information Technology" }];
    const { query, result } = await firstProgramPlanQuery(stub, ADMIN, {});

    assert.ok(Array.isArray(result), "three consumers read this array today");
    assert.equal(query.select.programCourses, undefined, "the passthrough payload does not grow");
    assert.deepEqual(query.orderBy, { name: "asc" });
    assert.equal(stub.calls.programCounts.length, 0);
  });
});

test("a paged plan request carries its own placements so the dialog needs no course join", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    stub.rows.programs = [{ id: BSIT }, { id: "program-bscs" }];
    const { query, result } = await firstProgramPlanQuery(stub, CHAIR, {
      page: "1",
      pageSize: "1",
      sort: "coursesMapped:desc",
    });

    assert.deepEqual(query.take, 1);
    assert.deepEqual(query.orderBy, { programCourses: { _count: "desc" } });
    assert.deepEqual(query.select.programCourses.select, {
      id: true,
      programId: true,
      courseId: true,
      yearLevel: true,
      semester: true,
      courseDescription: true,
      prerequisites: true,
      corequisites: true,
      course: { select: { courseCode: true, title: true, units: true } },
    });
    assert.deepEqual(
      { total: result.total, page: result.page, pageSize: result.pageSize },
      { total: 2, page: 1, pageSize: 1 },
    );
  });
});

test("a paged course row carries its syllabus lock", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    stub.rows.courses = [{ id: "c1" }];
    stub.prisma.syllabus.findMany = async () => [
      { id: "s1", courseId: "c1", status: "APPROVED" },
    ];
    const { result } = await firstCourseQuery(stub, TEACHER, {
      page: "1",
      pageSize: "9",
    });

    assert.deepEqual(result.courses[0].syllabusLock, {
      id: "s1",
      status: "APPROVED",
    });
  });
});
