const test = require("node:test");
const assert = require("node:assert/strict");
const {
  CourseOutcomeCatalogInputSchema,
} = require("@syllabus-system/shared");
const {
  listCourseOutcomeCatalogs,
  saveCourseOutcomeCatalog,
} = require("../src/modules/settings/standards.service");

const actor = { id: "admin", role: "ADMIN" };
const input = {
  programId: "program",
  courseId: "course",
  revision: 0,
  items: [{ id: "co-1", code: "CO1", text: "Design a normalized schema." }],
};

function createClient(overrides = {}) {
  return {
    program: {
      findMany: async () => [{ id: "program", name: "Computing" }],
    },
    curriculumCourse: {
      findFirst: async () => ({ id: "placement" }),
      findMany: async () => [],
    },
    courseOutcomeCatalog: {
      findUnique: async () => null,
      findMany: async () => [],
      create: async ({ data }) => ({ id: "catalog", revision: 1, ...data }),
      updateMany: async () => ({ count: 1 }),
    },
    ...overrides,
  };
}

test("course outcome input rejects duplicate ids and codes", () => {
  assert.equal(
    CourseOutcomeCatalogInputSchema.safeParse({
      ...input,
      items: [input.items[0], { id: "co-1", code: "CO2", text: "Another outcome" }],
    }).success,
    false,
  );
  assert.equal(
    CourseOutcomeCatalogInputSchema.safeParse({
      ...input,
      items: [input.items[0], { id: "co-2", code: "co1", text: "Another outcome" }],
    }).success,
    false,
  );
});

test("creates a catalog for a course placed in the program", async () => {
  const result = await saveCourseOutcomeCatalog(input, actor, createClient());
  assert.equal(result.revision, 1);
  assert.deepEqual(result.items, input.items);
});

test("updates with an atomic revision guard and rejects stale revisions", async () => {
  const client = createClient({
    courseOutcomeCatalog: {
      findUnique: async () => ({ id: "catalog", revision: 2 }),
    },
  });
  await assert.rejects(
    saveCourseOutcomeCatalog({ ...input, revision: 1 }, actor, client),
    (error) => error.statusCode === 409 || error.status === 409,
  );
});

test("rejects staff writes and courses outside the program", async () => {
  await assert.rejects(
    saveCourseOutcomeCatalog(input, { id: "staff", role: "STAFF" }, createClient()),
    (error) => error.statusCode === 403 || error.status === 403,
  );

  const client = createClient({
    curriculumCourse: { findFirst: async () => null, findMany: async () => [] },
  });
  await assert.rejects(
    saveCourseOutcomeCatalog(input, actor, client),
    (error) => error.statusCode === 400 || error.status === 400,
  );
});

test("lists and deduplicates courses placed in multiple program curricula", async () => {
  const placements = [
    { curriculum: { programId: "program" }, course: { id: "course", courseCode: "CS101", title: "Programming" } },
    { curriculum: { programId: "program" }, course: { id: "course", courseCode: "CS101", title: "Programming" } },
  ];
  const client = createClient({
    curriculumCourse: { findFirst: async () => null, findMany: async () => placements },
  });
  const result = await listCourseOutcomeCatalogs(actor, client);
  assert.equal(result.coursesByProgram.program.length, 1);
});
