"use strict";

// Program scope on the curriculum and course endpoints.
// Run: node --test tests/curriculum-write-scope.test.js
//
// Three rules are covered here. A Program Chair may create, edit and delete
// curricula only inside the program the admin assigned to them — hiding
// another program's rows from the list is the UI, this is the boundary. Dean
// staff are roleless and cross-program, so they pass these checks unscoped.
// And rewriting a course's placements is authoritative only for the rows the
// caller owns: another program's placement of the same course survives, and so
// do the instructor links of a placement whose payload says nothing about
// assignments, because the course drawer posts exactly such a payload on save.
// Finally the course list itself is scoped, because a placement row carries the
// other program's term, level, prerequisites and teaching roster.
//
// Services destructure `prisma` when they are first required, so every run
// drops the cached copies (including program-scope, which now lives in
// src/shared) and requires them again while the stub is installed.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const { ROLES } = require(path.resolve(__dirname, "..", "src", "shared", "constants", "roles"));

const BSIT = "program-bsit";
const BSCS = "program-bscs";

const CHAIR = { id: "pc-bsit", role: ROLES.PC };
const ADMIN = { id: "admin-1", role: ROLES.ADMIN };
const TEACHER = { id: "teacher-1", role: ROLES.INSTRUCTOR };
const OUTSIDER = { id: "teacher-9", role: ROLES.INSTRUCTOR };

const CURRICULUM_SERVICE = ["src", "modules", "courses", "curriculum.service.js"];
const COURSES_SERVICE = ["src", "modules", "courses", "courses.service.js"];

// `CS101` is placed in both programs, which is the shape that used to be
// destroyed: the BSIT chair's form carries the whole set, and the rewrite took
// the unsubmitted rows with it.
function sharedCoursePlacements() {
  return [
    {
      id: "placement-bsit",
      curriculumId: "curr-bsit",
      semester: "1st Semester",
      course: { courseCode: "CS101", title: "Intro" },
      instructors: [{ id: TEACHER.id }],
      curriculum: { programId: BSIT, name: "BSIT 2024" },
    },
    {
      id: "placement-bscs",
      curriculumId: "curr-bscs",
      semester: "1st Semester",
      course: { courseCode: "CS101", title: "Intro" },
      instructors: [{ id: OUTSIDER.id }],
      curriculum: { programId: BSCS, name: "BSCS 2024" },
    },
  ];
}

function makeStub({
  userPrograms = new Map([[CHAIR.id, BSIT]]),
  curricula = new Map([
    ["curr-bsit", { id: "curr-bsit", name: "BSIT 2024", programId: BSIT }],
    ["curr-bscs", { id: "curr-bscs", name: "BSCS 2024", programId: BSCS }],
  ]),
  placements = sharedCoursePlacements(),
  placementCount = 0,
  teachers = new Map([
    [TEACHER.id, ROLES.INSTRUCTOR],
    [OUTSIDER.id, ROLES.INSTRUCTOR],
    ["teacher-2", ROLES.INSTRUCTOR],
    ["pc-other", ROLES.PC],
    ["admin-2", ROLES.ADMIN],
    ["staff-dean", ROLES.STAFF],
  ]),
} = {}) {
  const calls = {
    curriculumCreates: [],
    curriculumUpdates: [],
    curriculumDeletes: [],
    curriculumFindMany: [],
    curriculumFindFirst: [],
    programListWhere: "unset",
    placementDeletes: [],
    placementCreates: [],
    placementUpdates: [],
    courseListQueries: [],
    courseDeletes: [],
    courseUpdates: [],
    syllabusUpdates: [],
    userRoleLookups: [],
  };

  const prisma = {
    user: {
      findUnique: async ({ where }) => ({ programId: userPrograms.get(where.id) ?? null }),
      findMany: async ({ where }) => {
        calls.userRoleLookups.push(where);
        const requested = where?.id?.in ?? [];
        return requested
          .filter((id) => teachers.has(id))
          .filter(
            (id) => where?.role?.in === undefined || where.role.in.includes(teachers.get(id)),
          )
          .map((id) => ({ id }));
      },
    },
    curriculum: {
      findUnique: async ({ where }) => curricula.get(where.id) ?? null,
      // The detail read applies the caller's program scope in the same where
      // clause as the id, so the stub has to honour both halves.
      findFirst: async (args) => {
        calls.curriculumFindFirst.push(args ?? {});
        const programId = args?.where?.programId;
        return (
          [...curricula.values()].find(
            (curriculum) =>
              curriculum.id === args?.where?.id &&
              (programId === undefined ||
                (Array.isArray(programId.in) ? programId.in : [programId]).includes(
                  curriculum.programId,
                )),
          ) ?? null
        );
      },
      findMany: async (args) => {
        calls.curriculumFindMany.push(args ?? {});
        const requested = args?.where?.id?.in;
        if (requested) {
          return [...curricula.values()]
            .filter((curriculum) => requested.includes(curriculum.id))
            .map((curriculum) => ({ id: curriculum.id, programId: curriculum.programId }));
        }
        return [...curricula.values()];
      },
      create: async ({ data }) => {
        calls.curriculumCreates.push(data);
        return { id: "curr-new", ...data };
      },
      update: async (args) => {
        calls.curriculumUpdates.push(args);
        return { id: args.where.id };
      },
      delete: async (args) => {
        calls.curriculumDeletes.push(args.where.id);
        return { id: args.where.id };
      },
    },
    curriculumCourse: {
      count: async () => placementCount,
      findMany: async () => placements,
      findUnique: async ({ where }) => {
        const { curriculumId } = where?.curriculumId_courseId ?? {};
        // The fixture models one course seated in both programs, so the join is
        // identified by its curriculum alone.
        const placement = placements.find((candidate) => candidate.curriculumId === curriculumId);
        return (
          placement && {
            id: placement.id,
            semester: placement.semester,
            course: placement.course,
            instructors: placement.instructors.map((instructor) => ({ id: instructor.id })),
            curriculum: placement.curriculum,
          }
        );
      },
      createMany: async ({ data }) => {
        calls.placementCreates.push(...data);
        return { count: data.length };
      },
      deleteMany: async (args) => {
        calls.placementDeletes.push(args.where);
        return { count: 0 };
      },
      create: async ({ data }) => {
        calls.placementCreates.push(data);
        return { id: "placement-new", ...data };
      },
      update: async (args) => {
        calls.placementUpdates.push(args);
        return { id: args.where.id };
      },
    },
    courses: {
      findUnique: async () => ({
        id: "course-1",
        courseCode: "CS101",
        title: "Intro",
        units: 3,
        classes: [{ type: "LECTURE", hours: 3 }],
      }),
      findFirst: async () => null,
      findMany: async (args) => {
        calls.courseListQueries.push(args ?? {});
        return [];
      },
      count: async () => 0,
      create: async ({ data }) => ({ id: "course-new", ...data }),
      update: async (args) => {
        calls.courseUpdates.push(args);
        return { id: args.where.id };
      },
      delete: async (args) => {
        calls.courseDeletes.push(args.where.id);
        return { id: args.where.id };
      },
    },
    syllabus: {
      findMany: async () => [{ id: "syllabus-1" }],
      update: async (args) => {
        calls.syllabusUpdates.push(args);
        return { id: args.where.id };
      },
    },
    program: {
      findMany: async (args) => {
        calls.programListWhere = args?.where;
        return [];
      },
    },
    // updateCurriculum and createCurriculum run their writes in a transaction.
    $transaction: async (fn) => fn(prisma),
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

function fresh(relativeParts) {
  const target = path.resolve(__dirname, "..", ...relativeParts);
  delete require.cache[require.resolve(target)];
  delete require.cache[
    require.resolve(path.resolve(__dirname, "..", "src", "shared", "lib", "program-scope.js"))
  ];
  return require(target);
}

async function rejectedWith(promise, message, status) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.message, message);
    assert.equal(error.status, status);
    return true;
  });
}

// --- curriculum writes are program-scoped -----------------------------------

test("a chair may create a curriculum inside their own program", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await service.createCurriculum({ name: "BSIT 2025", programId: BSIT, courses: [] }, CHAIR);

    assert.equal(stub.calls.curriculumCreates.length, 1);
    assert.equal(stub.calls.curriculumCreates[0].programId, BSIT);
  });
});

test("a chair may not create a curriculum for another program", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await rejectedWith(
      service.createCurriculum({ name: "BSCS 2025", programId: BSCS, courses: [] }, CHAIR),
      "You can only manage records in your own program.",
      403,
    );

    assert.equal(stub.calls.curriculumCreates.length, 0);
  });
});

test("an unassigned chair is told to get a program", async () => {
  const stub = makeStub({ userPrograms: new Map() });

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await rejectedWith(
      service.createCurriculum({ name: "Anything", programId: BSIT, courses: [] }, CHAIR),
      "Your account is not assigned to a program. An administrator must set it first.",
      403,
    );
  });
});

test("an admin may create a curriculum for any program", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await service.createCurriculum({ name: "BSCS 2025", programId: BSCS, courses: [] }, ADMIN);

    assert.equal(stub.calls.curriculumCreates.length, 1);
  });
});

test("a chair may not edit another program's curriculum by posting their own programId", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await rejectedWith(
      service.updateCurriculum("curr-bscs", { name: "Hijacked", programId: BSIT, courses: [] }, CHAIR),
      "You can only manage records in your own program.",
      403,
    );

    assert.equal(stub.calls.curriculumUpdates.length, 0);
  });
});

test("a chair may not move their curriculum into another program", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await rejectedWith(
      service.updateCurriculum("curr-bsit", { name: "BSIT 2024", programId: BSCS, courses: [] }, CHAIR),
      "You can only manage records in your own program.",
      403,
    );

    assert.equal(stub.calls.curriculumUpdates.length, 0);
  });
});

test("a chair may delete their own empty curriculum", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await service.deleteCurriculum("curr-bsit", CHAIR);
    assert.deepEqual(stub.calls.curriculumDeletes, ["curr-bsit"]);
  });
});

test("the permission check comes before another program's curriculum is inspected", async () => {
  const stub = makeStub({ placementCount: 5 });

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await rejectedWith(
      service.deleteCurriculum("curr-bscs", CHAIR),
      "You can only manage records in your own program.",
      403,
    );
  });
});

// --- the lists agree with the writes ----------------------------------------

test("the curriculum list is filtered to the caller's program", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await service.listCurricula(CHAIR);
    assert.deepEqual(stub.calls.curriculumFindMany[0].where, { programId: { in: [BSIT] } });

    await service.listPrograms(CHAIR);
    assert.deepEqual(stub.calls.programListWhere, { id: { in: [BSIT] } });
  });
});

test("an unassigned chair's list matches nothing instead of everything", async () => {
  const stub = makeStub({ userPrograms: new Map() });

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await service.listCurricula(CHAIR);
    assert.deepEqual(stub.calls.curriculumFindMany[0].where, { programId: "0" });
  });
});

test("an admin's list stays unfiltered", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await service.listCurricula(ADMIN);
    assert.deepEqual(stub.calls.curriculumFindMany[0].where, {});
  });
});

// --- a curriculum read by id reaches as far as the list ---------------------

test("a chair may open a curriculum of their own program", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    const curriculum = await service.getCurriculumById("curr-bsit", CHAIR);

    assert.equal(curriculum.id, "curr-bsit");
    assert.deepEqual(stub.calls.curriculumFindFirst[0].where, {
      id: "curr-bsit",
      programId: { in: [BSIT] },
    });
  });
});

test("another program's curriculum reads as missing, not as forbidden", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await rejectedWith(
      service.getCurriculumById("curr-bscs", CHAIR),
      "Curriculum not found: curr-bscs.",
      404,
    );
  });
});

test("an unassigned chair's detail read matches nothing", async () => {
  const stub = makeStub({ userPrograms: new Map() });

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    await rejectedWith(
      service.getCurriculumById("curr-bsit", CHAIR),
      "Curriculum not found: curr-bsit.",
      404,
    );
    assert.deepEqual(stub.calls.curriculumFindFirst[0].where, {
      id: "curr-bsit",
      programId: "0",
    });
  });
});

test("an admin's detail read carries no program filter", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(CURRICULUM_SERVICE);
    const curriculum = await service.getCurriculumById("curr-bscs", ADMIN);

    assert.equal(curriculum.id, "curr-bscs");
    assert.deepEqual(stub.calls.curriculumFindFirst[0].where, { id: "curr-bscs" });
  });
});

// --- a course rewrite only reaches the caller's own placements --------------

function entry(curriculumId, instructorIds) {
  return {
    curriculumId,
    yearLevel: [2],
    semester: "1st Semester",
    ...(instructorIds === undefined ? {} : { instructorIds }),
  };
}

async function saveEntries(stub, { actor, curriculumEntries }) {
  const service = fresh(COURSES_SERVICE);
  return service.updateCourse({
    courseId: "course-1",
    data: { curriculumEntries },
    actor,
  });
}

test("a chair editing a shared course leaves the other program's placement alone", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    // The drawer prefills both placements, so the foreign one arrives untouched.
    await saveEntries(stub, {
      actor: CHAIR,
      curriculumEntries: [entry("curr-bsit"), entry("curr-bscs")],
    });

    assert.deepEqual(
      stub.calls.placementUpdates.map((call) => call.where.id),
      ["placement-bsit"],
    );
    assert.equal(stub.calls.placementDeletes.length, 0);
  });
});

test("a chair submitting only their own placement does not remove the other one", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, { actor: CHAIR, curriculumEntries: [entry("curr-bsit")] });

    assert.equal(stub.calls.placementDeletes.length, 0);
    assert.deepEqual(
      stub.calls.placementUpdates.map((call) => call.where.id),
      ["placement-bsit"],
    );
  });
});

test("an admin submitting only their own placement still removes the rest", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, { actor: ADMIN, curriculumEntries: [entry("curr-bsit")] });

    assert.deepEqual(stub.calls.placementDeletes, [{ id: { in: ["placement-bscs"] } }]);
  });
});

test("a chair may remove their own placement", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, { actor: CHAIR, curriculumEntries: [entry("curr-bscs")] });

    assert.deepEqual(stub.calls.placementDeletes, [{ id: { in: ["placement-bsit"] } }]);
  });
});

test("a chair may not place the course into another program's curriculum", async () => {
  const stub = makeStub({ placements: [sharedCoursePlacements()[0]] });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await rejectedWith(
      service.updateCourse({
        courseId: "course-1",
        data: { curriculumEntries: [entry("curr-bsit"), entry("curr-bscs")] },
        actor: CHAIR,
      }),
      "You can only place a course in a curriculum of your own program.",
      403,
    );
  });
});

test("an instructor rewrites only the placements naming them", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: TEACHER,
      curriculumEntries: [entry("curr-bsit"), entry("curr-bscs")],
    });

    assert.deepEqual(
      stub.calls.placementUpdates.map((call) => call.where.id),
      ["placement-bsit"],
    );
    assert.equal(stub.calls.placementDeletes.length, 0);
  });
});

test("an instructor's new placement links them even when the payload forgets it", async () => {
  const stub = makeStub({ placements: [sharedCoursePlacements()[0]] });

  await withStub(stub, async () => {
    // Teaching a shared course across programs is allowed; the row they add has
    // to name them, so the seat is never left unowned.
    await saveEntries(stub, {
      actor: TEACHER,
      curriculumEntries: [entry("curr-bsit"), entry("curr-bscs")],
    });

    const created = stub.calls.placementCreates[0];
    assert.equal(created.curriculumId, "curr-bscs");
    assert.deepEqual(created.instructors, { connect: [{ id: TEACHER.id }] });
  });
});

test("a new placement added by an admin stays unstaffed when nothing is named", async () => {
  const stub = makeStub({ placements: [sharedCoursePlacements()[0]] });

  await withStub(stub, async () => {
    await saveEntries(stub, { actor: ADMIN, curriculumEntries: [entry("curr-bscs")] });

    assert.equal(stub.calls.placementCreates[0].instructors, undefined);
  });
});

test("an instructor moves their own placement in the curriculum", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: TEACHER,
      curriculumEntries: [{ ...entry("curr-bsit"), yearLevel: [3], semester: "Summer" }],
    });

    const [call] = stub.calls.placementUpdates;
    assert.equal(call.where.id, "placement-bsit");
    assert.deepEqual(call.data.yearLevel, [3]);
    assert.equal(call.data.semester, "Summer");
    assert.equal(call.data.prerequisites, null);
  });
});

test("an instructor may still write the description of their own placement", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: TEACHER,
      curriculumEntries: [
        { ...entry("curr-bsit"), courseDescription: "Rewritten lab outline" },
      ],
    });

    assert.equal(stub.calls.placementUpdates[0].data.courseDescription, "Rewritten lab outline");
  });
});

test("the program owner still sets the schedule of their placement", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, { actor: CHAIR, curriculumEntries: [entry("curr-bsit")] });

    const [call] = stub.calls.placementUpdates;
    assert.deepEqual(call.data.yearLevel, [2]);
    assert.equal(call.data.semester, "1st Semester");
  });
});

// The shared fixture stores no schedule fields, so a submitted entry would
// always differ from it. These rows carry what `entry()` sends, which lets a
// notice test isolate the one omission it is about.
function placedRows() {
  return sharedCoursePlacements().map((placement) => ({
    ...placement,
    yearLevel: [2],
    courseDescription: null,
    prerequisites: null,
    corequisites: null,
  }));
}

test("a save that changes nothing a caller cannot write reports nothing", async () => {
  const stub = makeStub({ placements: placedRows() });

  await withStub(stub, async () => {
    const { notices } = await saveEntries(stub, {
      actor: TEACHER,
      curriculumEntries: [entry("curr-bsit"), entry("curr-bscs")],
    });

    assert.deepEqual(notices, []);
  });
});

test("a chair is told nothing about a placement their own program cannot see", async () => {
  const stub = makeStub({ placements: placedRows() });

  await withStub(stub, async () => {
    const { notices } = await saveEntries(stub, {
      actor: CHAIR,
      curriculumEntries: [entry("curr-bsit")],
    });

    assert.deepEqual(notices, []);
    assert.equal(stub.calls.placementDeletes.length, 0);
  });
});

test("an instructor is told which placement their save left alone", async () => {
  const stub = makeStub({ placements: placedRows() });

  await withStub(stub, async () => {
    const { notices } = await saveEntries(stub, {
      actor: TEACHER,
      curriculumEntries: [
        entry("curr-bsit"),
        { ...entry("curr-bscs"), courseDescription: "Another program's outline" },
      ],
    });

    assert.deepEqual(notices, [
      "BSCS 2024 — not saved. You are not assigned to this placement.",
    ]);
  });
});

test("an instructor is told when removing a foreign placement did not happen", async () => {
  const stub = makeStub({ placements: placedRows() });

  await withStub(stub, async () => {
    const { notices } = await saveEntries(stub, {
      actor: TEACHER,
      curriculumEntries: [entry("curr-bsit")],
    });

    assert.deepEqual(notices, [
      "BSCS 2024 — kept. You are not assigned to this placement.",
    ]);
    assert.equal(stub.calls.placementDeletes.length, 0);
  });
});

test("an admin is told nothing, because every write of theirs lands", async () => {
  const stub = makeStub({ placements: placedRows() });

  await withStub(stub, async () => {
    const { notices } = await saveEntries(stub, {
      actor: ADMIN,
      curriculumEntries: [entry("curr-bsit"), entry("curr-bscs")],
    });

    assert.deepEqual(notices, []);
  });
});

test("an unassigned chair rewrites nothing", async () => {
  const stub = makeStub({ userPrograms: new Map() });

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: CHAIR,
      curriculumEntries: [entry("curr-bsit"), entry("curr-bscs")],
    });

    assert.equal(stub.calls.placementUpdates.length, 0);
    assert.equal(stub.calls.placementDeletes.length, 0);
  });
});

// --- assignments survive a save that never mentions them -------------------

test("omitting instructorIds keeps the links the row already had", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, { actor: CHAIR, curriculumEntries: [entry("curr-bsit")] });

    const [call] = stub.calls.placementUpdates;
    assert.equal(call.where.id, "placement-bsit");
    assert.equal(call.data.instructors, undefined);
    assert.equal(call.data.semester, "1st Semester");
  });
});

test("an explicit empty instructorIds clears the links", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: CHAIR,
      curriculumEntries: [entry("curr-bsit", [])],
    });

    assert.deepEqual(stub.calls.placementUpdates[0].data.instructors, { set: [] });
  });
});

test("an explicit instructorIds replaces the links", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: CHAIR,
      curriculumEntries: [entry("curr-bsit", ["teacher-2"])],
    });

    assert.deepEqual(stub.calls.placementUpdates[0].data.instructors, {
      set: [{ id: "teacher-2" }],
    });
  });
});

test("a placement added by a course save connects the instructors it names", async () => {
  const stub = makeStub({ placements: [sharedCoursePlacements()[1]] });

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.createCourse(
      {
        courseCode: "CS999",
        title: "New Course",
        units: 3,
        curriculumEntries: [entry("curr-bsit", [TEACHER.id])],
      },
      CHAIR,
    );

    assert.deepEqual(stub.calls.placementCreates[0].instructors, {
      connect: [{ id: TEACHER.id }],
    });
  });
});

test("a chair may not create a course placed in another program's curriculum", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await rejectedWith(
      service.createCourse(
        {
          courseCode: "CS998",
          title: "Foreign Placement",
          units: 3,
          curriculumEntries: [entry("curr-bscs", [TEACHER.id])],
        },
        CHAIR,
      ),
      "You can only place a course in a curriculum of your own program.",
      403,
    );

    assert.equal(stub.calls.curriculumCreates.length, 0);
  });
});

// --- the course list reads placements inside the program only ----------------

async function firstCourseListQuery(actor) {
  const stub = makeStub();

  return withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCourses({ actor });
    return stub.calls.courseListQueries[0];
  });
}

test("a chair's course list carries only their program's placements", async () => {
  const query = await firstCourseListQuery(CHAIR);
  const inOwnProgram = { curriculum: { programId: { in: [BSIT] } } };

  assert.deepEqual(query.where, { curriculum: { some: inOwnProgram } });
  assert.deepEqual(query.select.curriculum.where, inOwnProgram);
});

test("an unassigned reviewer's course list matches no placement", async () => {
  const unassignedChair = { id: "pc-unassigned", role: ROLES.PC };
  const query = await firstCourseListQuery(unassignedChair);
  const matchesNothing = { curriculum: { programId: "0" } };

  assert.deepEqual(query.where, { curriculum: { some: matchesNothing } });
  assert.deepEqual(query.select.curriculum.where, matchesNothing);
});

test("an admin's or a teacher's course list carries no program filter", async () => {
  for (const actor of [ADMIN, TEACHER]) {
    const query = await firstCourseListQuery(actor);

    assert.deepEqual(query.where, {}, `${actor.role} sees every placement`);
    assert.equal(query.select.curriculum.where, undefined);
  }
});

// --- the teacher lookup narrows the placements it returns, not only the rows --

async function firstLookupQuery(instructorId) {
  const stub = makeStub();

  return withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.findCoursesAsLookup({ instructorId });
    return stub.calls.courseListQueries[0];
  });
}

test("a teacher's lookup carries only the placements naming them", async () => {
  const query = await firstLookupQuery(TEACHER.id);
  const namingTeacher = { instructors: { some: { id: TEACHER.id } } };

  assert.deepEqual(query.where, { curriculum: { some: namingTeacher } });
  assert.deepEqual(query.select.curriculum.where, namingTeacher);
  // The assignment dialog seeds its checkboxes from this roster, so narrowing the
  // rows of another program must not take the co-teachers off the teacher's own.
  assert.ok(query.select.curriculum.select.instructors);
});

// --- who may write a placement roster ---------------------------------------

async function rosterCall(stub, { actor, curriculumId, instructorIds }) {
  const service = fresh(COURSES_SERVICE);
  return service.assignInstructors({
    courseId: "course-1",
    curriculumId,
    instructorIds,
    actor,
  });
}

test("an instructor cannot join a placement or assign any instructors", async () => {
  for (const instructorIds of [[], [TEACHER.id], [OUTSIDER.id]]) {
    const stub = makeStub();
    await withStub(stub, async () => {
      await rejectedWith(
        rosterCall(stub, {
          actor: TEACHER,
          curriculumId: "curr-bsit",
          instructorIds,
        }),
        "Only a Program Chair can assign instructors to a course.",
        403,
      );

      assert.equal(stub.calls.placementUpdates.length, 0);
      assert.equal(stub.calls.syllabusUpdates.length, 0);
    });
  }
});

test("a chair may roster a placement inside their own program", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await rosterCall(stub, {
      actor: CHAIR,
      curriculumId: "curr-bsit",
      instructorIds: [TEACHER.id],
    });

    assert.deepEqual(stub.calls.placementUpdates[0].data.instructors, {
      set: [{ id: TEACHER.id }],
    });
    // The syllabus rows show the roster, so the snapshot follows the placement.
    assert.deepEqual(stub.calls.syllabusUpdates[0].data.instructors, {
      set: [{ id: TEACHER.id }],
    });
  });
});

test("a manual roster set replaces the placement roster and syncs syllabi", async () => {
  const stub = makeStub({
    placements: [
      { ...sharedCoursePlacements()[0], instructors: [{ id: OUTSIDER.id }] },
    ],
  });

  await withStub(stub, async () => {
    await rosterCall(stub, {
      actor: CHAIR,
      curriculumId: "curr-bsit",
      instructorIds: [TEACHER.id],
    });

    assert.deepEqual(stub.calls.placementUpdates[0].data.instructors, {
      set: [{ id: TEACHER.id }],
    });
    assert.deepEqual(stub.calls.syllabusUpdates[0].data.instructors, {
      set: [{ id: TEACHER.id }],
    });
  });
});

test("a chair may not roster another program's placement", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await rejectedWith(
      rosterCall(stub, {
        actor: CHAIR,
        curriculumId: "curr-bscs",
        instructorIds: [OUTSIDER.id],
      }),
      "You can only assign instructors to a course in your own program.",
      403,
    );

    assert.equal(stub.calls.placementUpdates.length, 0);
    assert.equal(stub.calls.syllabusUpdates.length, 0);
  });
});

test("a reviewer with no assigned program is told to get one", async () => {
  const stub = makeStub({ userPrograms: new Map() });

  await withStub(stub, async () => {
    await rejectedWith(
      rosterCall(stub, {
        actor: CHAIR,
        curriculumId: "curr-bsit",
        instructorIds: [TEACHER.id],
      }),
      "Your account is not assigned to a program. An administrator must set it first.",
      403,
    );
  });
});

test("an assignment cannot name an account that may not teach", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await rejectedWith(
      rosterCall(stub, {
        actor: CHAIR,
        curriculumId: "curr-bsit",
        instructorIds: [TEACHER.id, "staff-dean"],
      }),
      "One or more of the selected instructors cannot be assigned to a course.",
      400,
    );

    assert.equal(stub.calls.placementUpdates.length, 0);
    assert.equal(stub.calls.syllabusUpdates.length, 0);
  });
});

test("an assignment may name an administrator or a chair who teaches", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await rosterCall(stub, {
      actor: ADMIN,
      curriculumId: "curr-bsit",
      instructorIds: ["admin-2", "pc-other"],
    });

    assert.deepEqual(stub.calls.placementUpdates[0].data.instructors, {
      set: [{ id: "admin-2" }, { id: "pc-other" }],
    });
  });
});

// --- deleting a course crosses every program that seated it ------------------

async function deleteCall(stub, actor) {
  const service = fresh(COURSES_SERVICE);
  return service.deleteCourse({ courseId: "course-1", actor });
}

test("an admin may delete a course two programs seated", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await deleteCall(stub, ADMIN);

    assert.deepEqual(stub.calls.courseDeletes, ["course-1"]);
  });
});

test("a chair may delete a course only their own program seated", async () => {
  const stub = makeStub({ placements: [sharedCoursePlacements()[0]] });

  await withStub(stub, async () => {
    await deleteCall(stub, CHAIR);

    assert.deepEqual(stub.calls.courseDeletes, ["course-1"]);
  });
});

test("a chair may not delete a course another program also seated", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await rejectedWith(
      deleteCall(stub, CHAIR),
      "This course is also placed in a curriculum outside your program. Only an administrator can remove it.",
      403,
    );

    assert.equal(stub.calls.courseDeletes.length, 0);
  });
});

test("a teacher may not delete a course they teach", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await rejectedWith(
      deleteCall(stub, TEACHER),
      "Only an administrator can remove this course.",
      403,
    );

    assert.equal(stub.calls.courseDeletes.length, 0);
  });
});

test("a course no curriculum seated is an administrator's to clear", async () => {
  const stub = makeStub({ placements: [] });

  await withStub(stub, async () => {
    await rejectedWith(
      deleteCall(stub, CHAIR),
      "Only an administrator can remove this course.",
      403,
    );

    assert.equal(stub.calls.courseDeletes.length, 0);
  });
});

// --- pre/co and placements do not take SIAS ownership ----------------------

test("a placement-only save does not mark the course manual", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    await saveEntries(stub, {
      actor: CHAIR,
      curriculumEntries: [entry("curr-bsit")],
    });

    assert.equal(stub.calls.courseUpdates.length, 1);
    assert.equal("manualOverride" in stub.calls.courseUpdates[0].data, false);
  });
});

test("a course field change marks the course manual", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.updateCourse({
      courseId: "course-1",
      data: { title: "New title" },
      actor: ADMIN,
    });

    assert.equal(stub.calls.courseUpdates[0].data.manualOverride, true);
  });
});

test("a class component change marks the course manual", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.updateCourse({
      courseId: "course-1",
      data: { classes: [{ type: "LAB", hours: 3 }] },
      actor: ADMIN,
    });

    assert.equal(stub.calls.courseUpdates[0].data.manualOverride, true);
  });
});

test("a no-op save does not mark the course manual", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const service = fresh(COURSES_SERVICE);
    await service.updateCourse({
      courseId: "course-1",
      data: {
        courseCode: "CS101",
        title: "Intro",
        units: 3,
        classes: [
          { type: "LECTURE", hours: 3 },
          { type: "LAB", hours: 0 },
        ],
      },
      actor: ADMIN,
    });

    assert.equal("manualOverride" in stub.calls.courseUpdates[0].data, false);
  });
});
