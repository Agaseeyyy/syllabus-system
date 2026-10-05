"use strict";

// Server-side search, filter, sort and pagination for the course and curriculum
// catalogs. Run: node --test tests/course-list-query.test.js
//
// Both catalogs page in the database now, but both endpoints keep answering the
// way they always did when no `page` arrives — `/v1/curriculums` feeds the
// syllabus create page, the syllabi list and the courses filter Select, and a
// new response shape would break all three. So the tests below check both
// halves: the bare passthrough, and the paginated object.
//
// The second rule they hold is the one a naive filter would break. The course
// list nests the program scope twice — once to pick rows, once to trim the
// placements inside them — because a placement carries another program's term,
// level and teaching roster. User search terms therefore go into a sibling `AND`
// array instead of being merged into that object, and `mine` stays inside
// `curriculum.some` so the de-scoping still applies.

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

const COURSES_SERVICE = ["src", "modules", "courses", "courses.service.js"];
const CURRICULUM_SERVICE = ["src", "modules", "courses", "curriculum.service.js"];

function makeStub({ programId = null } = {}) {
  const calls = {
    courseQueries: [],
    courseCounts: [],
    curriculumQueries: [],
    curriculumCounts: [],
  };
  const rows = { courses: [], curricula: [] };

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
    curriculum: {
      findMany: async (args) => {
        calls.curriculumQueries.push(args);
        return page(rows.curricula, args);
      },
      count: async (args) => {
        calls.curriculumCounts.push(args);
        return rows.curricula.length;
      },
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

test("the curriculum and my-courses filters both stay inside curriculum.some", () => {
  assert.deepEqual(coursesQuery.buildCourseFilters({ curriculumId: "curr-1" }), [
    { curriculum: { some: { curriculumId: "curr-1" } } },
  ]);
  // A course seated in several programs must still lose the sibling placements,
  // so the roster condition nests inside the same `some` the scope uses.
  assert.deepEqual(coursesQuery.buildCourseFilters({ instructorId: TEACHER.id }), [
    { curriculum: { some: { instructors: { some: { id: TEACHER.id } } } } },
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

    const scoped = { curriculum: { some: { curriculum: { programId: { in: [BSIT] } } } } };
    const placementless = stub.calls.courseCounts[1];
    // A placement-free course is outside the chair's scope by definition, so the
    // two conditions must be ANDed rather than merged into one `curriculum` key.
    assert.deepEqual(placementless.where, { AND: [scoped, { curriculum: { none: {} } }] });
  });
});

test("mine=1 adds the roster filter and mine=0 does not", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    const mine = { curriculum: { some: { instructors: { some: { id: TEACHER.id } } } } };

    const on = await service.findCourses({ actor: TEACHER, query: { mine: "1", page: "1" } });
    assert.ok(on.courses);
    assert.deepEqual(stub.calls.courseQueries[0].where.AND[1], mine);

    await service.findCourses({ actor: TEACHER, query: { mine: "0", page: "1" } });
    // Off removes the roster filter, not the approval-scoping filter.
    assert.deepEqual(
      stub.calls.courseQueries[1].where,
      { AND: [{}, { OR: [{ status: "APPROVED" }, { createdById: TEACHER.id }] }] },
      "off means no roster condition",
    );
  });
});

test("a chair's paged list keeps the program filter on the rows and the placements", async () => {
  const stub = makeStub({ programId: BSIT });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCourses({ actor: CHAIR, query: { q: "intro", page: "1", pageSize: "9" } });

    const inOwnProgram = { curriculum: { programId: { in: [BSIT] } } };
    const { where, select } = stub.calls.courseQueries[0];
    assert.deepEqual(where.AND[0], { curriculum: { some: inOwnProgram } });
    assert.deepEqual(where.AND[1].OR[1].title, { contains: "intro", mode: "insensitive" });
    assert.deepEqual(select.curriculum.where, inOwnProgram, "sibling placements stay off the row");
  });
});

test("the course options list returns scalars only", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCourseOptions({ actor: ADMIN });

    const query = stub.calls.courseQueries[0];
    assert.deepEqual(query.select, { id: true, courseCode: true, title: true });
    assert.deepEqual(query.orderBy, { courseCode: "asc" });
    assert.equal(query.where.AND, undefined, "no page filters narrow the pickers");
  });
});

// --- the curriculum query builder --------------------------------------------

test("a curriculum sort builds its own relation order or falls back", () => {
  assert.deepEqual(curriculumQuery.parseSort("name:desc"), { name: "desc" });
  assert.deepEqual(curriculumQuery.parseSort("program"), { program: { name: "asc" } });
  assert.deepEqual(curriculumQuery.parseSort("coursesMapped:desc"), {
    courses: { _count: "desc" },
  });
  assert.deepEqual(curriculumQuery.parseSort("id:asc"), { createdAt: "desc" });
  assert.deepEqual(curriculumQuery.parseSort(undefined), { createdAt: "desc" });
});

test("a curriculum program filter cannot overwrite the scope filter", () => {
  assert.deepEqual(curriculumQuery.buildCurriculumFilters({ q: " bsit ", programId: BSIT }), [
    { name: { contains: "bsit", mode: "insensitive" } },
    { programId: BSIT },
  ]);
  assert.deepEqual(curriculumQuery.buildCurriculumFilters({}), []);
});

// --- the curriculum list ------------------------------------------------------

async function firstCurriculumQuery(stub, actor, query) {
  const service = fresh(CURRICULUM_SERVICE);
  const result = await service.listCurricula(actor, query);
  return { query: stub.calls.curriculumQueries[0], result };
}

test("a curriculum request with no page answers as the original bare array", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    stub.rows.curricula = [{ id: "curr-1" }];
    const { query, result } = await firstCurriculumQuery(stub, ADMIN, {});

    assert.ok(Array.isArray(result), "three consumers read this array today");
    assert.equal(query.select.courses, undefined, "the passthrough payload does not grow");
    assert.deepEqual(query.orderBy, { createdAt: "desc" });
    assert.equal(stub.calls.curriculumCounts.length, 0);
  });
});

test("a paged curriculum request carries its own placements so the dialog needs no course join", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    stub.rows.curricula = [{ id: "curr-1" }, { id: "curr-2" }];
    const { query, result } = await firstCurriculumQuery(stub, CHAIR, {
      page: "1",
      pageSize: "1",
      sort: "coursesMapped:desc",
    });

    assert.deepEqual(query.take, 1);
    assert.deepEqual(query.orderBy, { courses: { _count: "desc" } });
    assert.deepEqual(query.select.courses.select, {
      id: true,
      courseId: true,
      yearLevel: true,
      semester: true,
      courseDescription: true,
      prerequisites: true,
      corequisites: true,
    });
    assert.deepEqual(
      { total: result.total, page: result.page, pageSize: result.pageSize },
      { total: 2, page: 1, pageSize: 1 },
    );
  });
});
