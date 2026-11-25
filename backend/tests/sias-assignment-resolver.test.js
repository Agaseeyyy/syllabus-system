const test = require("node:test");
const assert = require("node:assert/strict");

const {
  resolveTermAssignment,
  findTermAssignmentsForInstructor,
} = require("../src/modules/sias/assignment-resolver");

function clientWith(rows) {
  return {
    teachingAssignment: {
      findMany: async () => rows,
    },
  };
}

test("a term with no rows falls back to the curriculum roster", async () => {
  assert.equal(
    await resolveTermAssignment({
      courseId: "c1",
      instructorId: "u1",
      academicYear: "2025-2026",
      semester: "1st Semester",
      client: clientWith([]),
    }),
    null,
  );
});

test("a term with rows grants only the named instructors", async () => {
  const client = clientWith([{ instructorId: "u1" }, { instructorId: "u2" }]);
  assert.equal(
    await resolveTermAssignment({
      courseId: "c1",
      instructorId: "u1",
      academicYear: "2025-2026",
      semester: "1st Semester",
      client,
    }),
    true,
  );
  assert.equal(
    await resolveTermAssignment({
      courseId: "c1",
      instructorId: "u3",
      academicYear: "2025-2026",
      semester: "1st Semester",
      client,
    }),
    false,
  );
});

test("missing term inputs never query or decide", async () => {
  let queried = false;
  const client = {
    teachingAssignment: {
      findMany: async () => {
        queried = true;
        return [{ instructorId: "u1" }];
      },
    },
  };
  assert.equal(
    await resolveTermAssignment({
      courseId: "c1",
      instructorId: "u1",
      academicYear: "",
      semester: "1st Semester",
      client,
    }),
    null,
  );
  assert.equal(queried, false);
});

test("the instructor's term lookup returns course and placement hints", async () => {
  const rows = await findTermAssignmentsForInstructor({
    instructorId: "u1",
    academicYear: "2025-2026",
    semester: "1st Semester",
    client: clientWith([
      { courseId: "c1", curriculumId: "cur1", programId: "BSIT" },
    ]),
  });
  assert.deepEqual(rows, [
    { courseId: "c1", curriculumId: "cur1", programId: "BSIT" },
  ]);
});

test("a program-scoped term row does not grant a sibling program's placement", async () => {
  const client = {
    teachingAssignment: {
      findMany: async () => [
        { instructorId: "u1", curriculumId: null, programId: "BSIT" },
      ],
    },
    curriculum: {
      findUnique: async ({ where }) => ({
        programId: where.id === "cur-bsit" ? "BSIT" : "BLIS",
      }),
    },
  };

  assert.equal(
    await resolveTermAssignment({
      courseId: "c1",
      instructorId: "u1",
      curriculumId: "cur-bsit",
      academicYear: "2025-2026",
      semester: "1st Semester",
      client,
    }),
    true,
  );
  assert.equal(
    await resolveTermAssignment({
      courseId: "c1",
      instructorId: "u1",
      curriculumId: "cur-blis",
      academicYear: "2025-2026",
      semester: "1st Semester",
      client,
    }),
    false,
  );
});

test("a curriculum-scoped term row matches only that curriculum", async () => {
  const client = {
    teachingAssignment: {
      findMany: async () => [
        { instructorId: "u1", curriculumId: "cur-bsit", programId: "BSIT" },
      ],
    },
  };

  assert.equal(
    await resolveTermAssignment({
      courseId: "c1",
      instructorId: "u1",
      curriculumId: "cur-bsit",
      academicYear: "2025-2026",
      semester: "1st Semester",
      client,
    }),
    true,
  );
  assert.equal(
    await resolveTermAssignment({
      courseId: "c1",
      instructorId: "u1",
      curriculumId: "cur-other",
      academicYear: "2025-2026",
      semester: "1st Semester",
      client,
    }),
    false,
  );
});
