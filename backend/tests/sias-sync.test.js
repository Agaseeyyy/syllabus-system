const test = require("node:test");
const assert = require("node:assert/strict");

const { runSiasSync } = require("../src/modules/sias/sync.service");

const users = [
  { id: "u-azzler", name: "Ana Azzler", email: "azzler@x", siasInstructorCode: "AZZLER" },
];
const courses = [
  { id: "c-it101", courseCode: "IT 101", siasCourseCode: null, title: "Introduction to Computing" },
];
const programs = [{ id: "BSIT", name: "Information Technology" }];
const placements = [
  {
    id: "p-it101",
    courseId: "c-it101",
    curriculumId: "cur-bsit",
    yearLevel: [1],
    semester: "1st Semester",
    curriculum: { programId: "BSIT" },
  },
];

function fakePrisma(existing = []) {
  const calls = { created: [], updated: [], deleted: [], audits: [] };
  const db = {
    user: { findMany: async () => users },
    courses: { findMany: async () => courses },
    program: { findMany: async () => programs },
    curriculumCourse: { findMany: async () => placements },
    teachingAssignment: {
      findMany: async () => existing,
      create: async ({ data }) => {
        calls.created.push(data);
        return data;
      },
      update: async ({ where, data }) => {
        calls.updated.push({ where, data });
        return data;
      },
      deleteMany: async ({ where }) => {
        calls.deleted.push(where);
        return { count: where.id.in.length };
      },
    },
    auditLog: {
      create: async ({ data }) => {
        calls.audits.push(data);
        return data;
      },
    },
    $transaction: async (callback) => callback(db),
  };
  return { db, calls };
}

function fakeClient() {
  return {
    getFaculties: async () => ({
      data: [{ code: "AZZLER", name: "Ana Azzler" }],
    }),
    getSubjectLoad: async ({ instructor }) => ({
      data:
        instructor === "OTHER"
          ? []
          : [
              {
                instructor: "AZZLER",
                subject: "IT 101",
                section: "BSIT 1A",
                class: "D0001",
                schedule: { day: "Monday" },
              },
            ],
    }),
  };
}

const logger = { info: () => {} };

test("dry-run plans the term rows and writes nothing", async () => {
  const { db, calls } = fakePrisma();
  const report = await runSiasSync({
    period: "25-1",
    apply: false,
    instructorCode: "AZZLER",
    client: fakeClient(),
    prismaClient: db,
    logger,
  });

  assert.equal(report.mode, "dry-run");
  assert.equal(report.stats.assignments, 1);
  assert.equal(report.stats.created, 0);
  assert.equal(calls.created.length, 0);
  assert.equal(calls.audits.length, 0);
  assert.deepEqual(report.responseShape.subjectLoad.sort(), [
    "class",
    "instructor",
    "schedule",
    "section",
    "subject",
  ]);
});

test("apply creates the term row and writes one audit entry", async () => {
  const { db, calls } = fakePrisma();
  const report = await runSiasSync({
    period: "25-1",
    apply: true,
    instructorCode: "AZZLER",
    client: fakeClient(),
    prismaClient: db,
    logger,
  });

  assert.equal(report.stats.created, 1);
  assert.equal(calls.created.length, 1);
  assert.deepEqual(calls.created[0], {
    courseId: "c-it101",
    instructorId: "u-azzler",
    academicYear: "2025-2026",
    semester: "1st Semester",
    sectionKey: "D0001",
    source: "SIAS",
    curriculumId: "cur-bsit",
    programId: "BSIT",
    yearLevel: 1,
    periodCode: "25-1",
    section: "BSIT 1A",
    classCode: "D0001",
    schedule: { day: "Monday" },
    syncedAt: calls.created[0].syncedAt,
  });
  assert.equal(calls.audits.length, 1);
  assert.equal(calls.audits[0].action, "SIAS_SYNC");
  assert.equal(calls.audits[0].metadata.created, 1);
});

test("a second identical apply is unchanged", async () => {
  const existing = [
    {
      id: "ta-1",
      courseId: "c-it101",
      instructorId: "u-azzler",
      curriculumId: "cur-bsit",
      programId: "BSIT",
      yearLevel: 1,
      section: "BSIT 1A",
      classCode: "D0001",
      sectionKey: "D0001",
      periodCode: "25-1",
      schedule: { day: "Monday" },
    },
  ];
  const { db, calls } = fakePrisma(existing);
  const report = await runSiasSync({
    period: "25-1",
    apply: true,
    instructorCode: "AZZLER",
    client: fakeClient(),
    prismaClient: db,
    logger,
  });

  assert.equal(report.stats.unchanged, 1);
  assert.equal(report.stats.created, 0);
  assert.equal(report.stats.updated, 0);
  assert.equal(calls.created.length, 0);
  assert.equal(calls.updated.length, 0);
});

test("a full snapshot deletes SIAS rows that disappeared", async () => {
  const existing = [
    {
      id: "ta-stale",
      courseId: "c-gone",
      instructorId: "u-gone",
      curriculumId: null,
      programId: null,
      yearLevel: null,
      section: null,
      classCode: null,
      sectionKey: "default",
      periodCode: "25-1",
      schedule: null,
    },
  ];
  const { db, calls } = fakePrisma(existing);
  const report = await runSiasSync({
    period: "25-1",
    apply: true,
    client: fakeClient(),
    prismaClient: db,
    logger,
  });

  assert.equal(report.stats.deleted, 1);
  assert.deepEqual(calls.deleted[0], { id: { in: ["ta-stale"] } });
});

test("an instructor-scoped run never deletes other instructors' rows", async () => {
  const existing = [
    {
      id: "ta-other",
      courseId: "c-other",
      instructorId: "u-other",
      curriculumId: null,
      programId: null,
      yearLevel: null,
      section: null,
      classCode: null,
      sectionKey: "default",
      periodCode: "25-1",
      schedule: null,
    },
  ];
  const { db, calls } = fakePrisma(existing);
  const report = await runSiasSync({
    period: "25-1",
    apply: true,
    instructorCode: "AZZLER",
    client: fakeClient(),
    prismaClient: db,
    logger,
  });

  assert.equal(report.stats.deleted, 0);
  assert.equal(calls.deleted.length, 0);
});

test("an unknown period fails before any network or database work", async () => {
  let called = false;
  const client = {
    getFaculties: async () => {
      called = true;
      return {};
    },
  };
  await assert.rejects(
    () => runSiasSync({ period: "2025", client, prismaClient: fakePrisma().db }),
    /Invalid SIAS period/,
  );
  assert.equal(called, false);
});

test("an empty full snapshot is refused instead of clearing the term", async () => {
  const { db, calls } = fakePrisma();
  const client = {
    getFaculties: async () => ({ data: [] }),
    getSubjectLoad: async () => ({ data: [] }),
  };

  await assert.rejects(
    () =>
      runSiasSync({
        period: "25-1",
        apply: true,
        client,
        prismaClient: db,
        logger,
      }),
    /empty SIAS snapshot/,
  );
  assert.equal(calls.deleted.length, 0);
  assert.equal(calls.created.length, 0);
});

test("a full snapshot with no matched assignments is refused", async () => {
  const { db, calls } = fakePrisma();
  const client = {
    getFaculties: async () => ({ data: [] }),
    getSubjectLoad: async () => ({
      data: [{ instructor: "AZZLER", subject: "UNKNOWN 9", section: "BSIT 1A" }],
    }),
  };

  await assert.rejects(
    () =>
      runSiasSync({
        period: "25-1",
        apply: true,
        client,
        prismaClient: db,
        logger,
      }),
    /no matched assignments/,
  );
  assert.equal(calls.deleted.length, 0);
});

test("a partial parse refuses to apply without force", async () => {
  const { db, calls } = fakePrisma();
  const client = {
    getFaculties: async () => ({ data: [{ code: "AZZLER", name: "Ana Azzler" }] }),
    getSubjectLoad: async () => ({
      data: [
        { instructor: "AZZLER", subject: "IT 101", section: "BSIT 1A", class: "D0001" },
        { subject: "IT 101", section: "BSIT 1A", class: "D0002" },
      ],
    }),
  };

  await assert.rejects(
    () =>
      runSiasSync({
        period: "25-1",
        apply: true,
        instructorCode: "AZZLER",
        client,
        prismaClient: db,
        logger,
      }),
    /did not match the expected shape/,
  );
  assert.equal(calls.created.length, 0);

  const forced = await runSiasSync({
    period: "25-1",
    apply: true,
    force: true,
    instructorCode: "AZZLER",
    client,
    prismaClient: db,
    logger,
  });
  assert.equal(forced.stats.created, 1);
  assert.equal(calls.created.length, 1);
});

function selfClient() {
  return {
    getFaculties: async () => {
      throw new Error("self mode must not call the admin faculty list");
    },
    getAccountInfo: async () => ({
      data: { username: "AZZLER", name: "Ana Azzler", type: "inst" },
    }),
    getClassList: async () => ({
      data: [{ subject: "IT 101", section: "BSIT 1A", class: "D0001" }],
    }),
  };
}

test("self mode reads the signed-in instructor's class list", async () => {
  const { db } = fakePrisma();
  const report = await runSiasSync({
    period: "25-1",
    self: true,
    client: selfClient(),
    prismaClient: db,
    logger,
  });

  assert.equal(report.self, true);
  assert.equal(report.instructorCode, "AZZLER");
  assert.equal(report.stats.assignments, 1);
  assert.equal(report.stats.facultyRows, 0);
});

test("self mode applies without treating the run as a full snapshot", async () => {
  const { db, calls } = fakePrisma([
    {
      id: "ta-other",
      courseId: "c-other",
      instructorId: "u-other",
      curriculumId: null,
      programId: null,
      yearLevel: null,
      section: null,
      classCode: null,
      sectionKey: "default",
      periodCode: "25-1",
      schedule: null,
    },
  ]);
  const report = await runSiasSync({
    period: "25-1",
    self: true,
    apply: true,
    client: selfClient(),
    prismaClient: db,
    logger,
  });

  assert.equal(report.stats.created, 1);
  assert.equal(report.stats.deleted, 0);
  assert.equal(calls.deleted.length, 0);
});

test("self mode stamps the account code and name on rows that omit them", async () => {
  const { loadSelfRows } = require("../src/modules/sias/sync.service");
  const load = await loadSelfRows({
    client: selfClient(),
    period: "25-1",
  });

  assert.equal(load.code, "AZZLER");
  assert.equal(load.rows[0].instructor, "AZZLER");
  assert.equal(load.rows[0].instructorName, "Ana Azzler");
});

test("reports assignments that have no curriculum placement", async () => {
  const { db } = fakePrisma();
  db.courses.findMany = async () => [
    ...courses,
    {
      id: "c-it102",
      courseCode: "IT 102",
      siasCourseCode: null,
      title: "Data Structures",
    },
  ];
  db.curriculumCourse.findMany = async () => placements;
  const client = {
    getFaculties: async () => ({
      data: [{ code: "AZZLER", name: "Ana Azzler" }],
    }),
    getSubjectLoad: async () => ({
      data: [
        {
          instructor: "AZZLER",
          subject: "IT 102",
          section: "BSIT 2A",
          class: "D0002",
        },
      ],
    }),
  };
  const report = await runSiasSync({
    period: "25-1",
    client,
    prismaClient: db,
    logger,
  });

  assert.equal(report.stats.placementGaps, 1);
  assert.deepEqual(report.placementGaps[0], {
    courseCode: "IT 102",
    programId: "BSIT",
    yearLevel: 2,
    section: "BSIT 2A",
    classCode: "D0002",
    reason: "no_placement",
  });
});

test("a program-scoped run drops rows outside the program", async () => {
  const { db } = fakePrisma();
  const client = {
    getFaculties: async () => ({
      data: [
        { code: "AZZLER", name: "Ana Azzler" },
        { code: "OTHER", name: "Other Teacher" },
      ],
    }),
    getSubjectLoad: async () => ({
      data: [
        {
          instructor: "AZZLER",
          subject: "IT 101",
          section: "BSIT 1A",
          class: "D0001",
        },
        {
          instructor: "AZZLER",
          subject: "IT 101",
          section: "BSCS 1A",
          class: "D0002",
        },
      ],
    }),
  };
  const report = await runSiasSync({
    period: "25-1",
    programId: "BSIT",
    client,
    prismaClient: db,
    logger,
  });

  assert.equal(report.programId, "BSIT");
  assert.equal(report.stats.subjectRows, 2);
  assert.equal(report.stats.normalizedSubjectRows, 1);
  assert.equal(report.stats.scopedOutRows, 1);
  assert.equal(report.stats.facultyRows, 1);
  assert.equal(report.stats.assignments, 1);
});

test("a code-list run queries each instructor once", async () => {
  const { db } = fakePrisma();
  const calls = [];
  const client = {
    getFaculties: async () => ({
      data: [{ code: "AZZLER", name: "Ana Azzler" }],
    }),
    getSubjectLoad: async ({ instructor }) => {
      calls.push(instructor);
      return { data: [] };
    },
  };
  const report = await runSiasSync({
    period: "25-1",
    instructorCodes: ["AZZLER", "AZZLER", "OTHER"],
    client,
    prismaClient: db,
    logger,
  });

  assert.deepEqual(calls.sort(), ["AZZLER", "OTHER"]);
  assert.equal(report.stats.queriedInstructors, 2);
});

test("a failed instructor fetch is reported, not fatal", async () => {
  const { db } = fakePrisma();
  const client = {
    getFaculties: async () => ({ data: [] }),
    getSubjectLoad: async ({ instructor }) => {
      if (instructor === "BROKEN") {
        const error = new Error("Instructor code BROKEN doesn't exist.");
        error.status = 400;
        throw error;
      }
      return { data: [] };
    },
  };
  const report = await runSiasSync({
    period: "25-1",
    instructorCodes: ["AZZLER", "BROKEN"],
    client,
    prismaClient: db,
    logger,
  });

  assert.equal(report.stats.queriedInstructors, 2);
  assert.equal(report.stats.failedInstructors, 1);
  assert.equal(report.failedInstructors[0].code, "BROKEN");
  assert.match(report.failedInstructors[0].reason, /doesn't exist/);
});

test("apply refuses a batch with a failed instructor", async () => {
  const { db, calls } = fakePrisma();
  const client = {
    getFaculties: async () => ({ data: [] }),
    getSubjectLoad: async ({ instructor }) => {
      if (instructor === "BROKEN") throw new Error("SIAS is down");
      return { data: [] };
    },
  };

  await assert.rejects(
    runSiasSync({
      period: "25-1",
      apply: true,
      instructorCodes: ["AZZLER", "BROKEN"],
      client,
      prismaClient: db,
      logger,
    }),
    /Refusing to apply: 1 instructor fetch\(es\) failed \(BROKEN\)/,
  );
  assert.equal(calls.created.length, 0);
});

test("a program run resolves codes from unique faculty names", async () => {
  const { db } = fakePrisma();
  db.user.findMany = async () => [
    {
      id: "u-azzler",
      name: "Ana Azzler",
      email: "azzler@x",
      siasInstructorCode: null,
    },
  ];
  const calls = [];
  const client = {
    getFaculties: async () => ({
      data: [{ code: "AZZLER", name: "Azzler, Ana M." }],
    }),
    getSubjectLoad: async ({ instructor }) => {
      calls.push(instructor);
      return {
        data: [
          {
            instructor: "AZZLER",
            subject: "IT 101",
            section: "BSIT 1A",
            class: "D0001",
          },
        ],
      };
    },
  };

  const report = await runSiasSync({
    period: "25-1",
    programId: "BSIT",
    autoResolveProgramCodes: true,
    client,
    prismaClient: db,
    logger,
  });

  assert.deepEqual(calls, ["AZZLER"]);
  assert.equal(report.stats.assignments, 1);
  assert.equal(report.stats.unmappedProgramUsers, 0);
});

test("unmatched program names are reported, not queried", async () => {
  const { db } = fakePrisma();
  db.user.findMany = async () => [
    {
      id: "u-azzler",
      name: "Ana Azzler",
      email: "azzler@x",
      siasInstructorCode: "AZZLER",
    },
    {
      id: "u-nobody",
      name: "Nobody Here",
      email: "nobody@x",
      siasInstructorCode: null,
    },
  ];
  const calls = [];
  const client = {
    getFaculties: async () => ({
      data: [{ code: "AZZLER", name: "Azzler, Ana M." }],
    }),
    getSubjectLoad: async ({ instructor }) => {
      calls.push(instructor);
      return { data: [] };
    },
  };

  const report = await runSiasSync({
    period: "25-1",
    programId: "BSIT",
    autoResolveProgramCodes: true,
    client,
    prismaClient: db,
    logger,
  });

  assert.deepEqual(calls, ["AZZLER"]);
  assert.deepEqual(report.unmappedProgramUsers, [
    { name: "Nobody Here", reason: "not_found" },
  ]);
});

test("a program with no resolvable instructor refuses to sync", async () => {
  const { db } = fakePrisma();
  db.user.findMany = async () => [
    {
      id: "u-nobody",
      name: "Nobody Here",
      email: "nobody@x",
      siasInstructorCode: null,
    },
  ];
  const client = {
    getFaculties: async () => ({ data: [] }),
    getSubjectLoad: async () => ({ data: [] }),
  };

  await assert.rejects(
    runSiasSync({
      period: "25-1",
      programId: "BSIT",
    autoResolveProgramCodes: true,
      client,
      prismaClient: db,
      logger,
    }),
    /No instructor in program BSIT could be mapped/,
  );
});

test("a program-scoped apply never deletes rows outside its snapshot", async () => {
  const existing = [
    {
      id: "old",
      courseId: "c-it101",
      instructorId: "u-azzler",
      curriculumId: null,
      programId: "BSIT",
      yearLevel: 1,
      section: "BSIT 1A",
      classCode: "D0001",
      sectionKey: "D0001",
      schedule: null,
      periodCode: "25-1",
    },
  ];
  const { db, calls } = fakePrisma(existing);
  const report = await runSiasSync({
    period: "25-1",
    apply: true,
    programId: "BSIT",
    instructorCodes: ["AZZLER"],
    client: fakeClient(),
    prismaClient: db,
    logger,
  });

  assert.equal(calls.deleted.length, 0);
  assert.equal(report.stats.deleted, 0);
});
