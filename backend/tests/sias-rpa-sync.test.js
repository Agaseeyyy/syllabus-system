const test = require("node:test");
const assert = require("node:assert/strict");

const { syncFacultyCache } = require("../src/modules/sias/faculty/cache");
const {
  matchCourse,
  buildSubjectCatalog,
  planCourses,
} = require("../src/modules/sias/sync/course-plan");
const {
  applyElectiveMappings,
  planPlacements,
} = require("../src/modules/sias/sync/placement-plan");
const { planRosterLinks } = require("../src/modules/sias/sync/roster-plan");
const { readLegacySubjectLoad } = require("../src/modules/sias/normalize");
const { runRpaSync } = require("../src/modules/sias/sync/service");
const { writeRpaSync } = require("../src/modules/sias/sync/writer");
const {
  findSiasFacultyForUser,
  runInstructorSync,
} = require("../src/modules/sias/faculty/instructor-sync.service");
const { discoverInstructorScope } = require("../src/modules/sias/scope.service");
const { normalizeLoad } = require("../scripts/mock-sias");

const USERS = [
  { id: "u-1", name: "Ana Azzler", siasInstructorCode: "AZZLER" },
  { id: "u-2", name: "John Lorca", siasInstructorCode: "LORCA" },
  { id: "u-3", name: "Service Account", siasInstructorCode: "SERVICE" },
];
const PROGRAMS = [{ id: "BSIT", name: "Information Technology" }];

const FACULTIES = [
  {
    facultyId: "1",
    facultyCode: "AZZLER",
    facultyName: "Azzler, Ana",
    departmentCode: "CCS",
    departmentName: "College of Computer Studies",
  },
  {
    facultyId: "2",
    facultyCode: "LORCA",
    facultyName: "Lorca, John Ryan B.",
    departmentCode: "CCS",
    departmentName: "College of Computer Studies",
  },
  {
    facultyId: "3",
    facultyCode: "SERVICE",
    facultyName: "Service Account",
    departmentCode: "",
    departmentName: "",
  },
];

function loadRow({ section = "1", subject = "101", instructor = "1", code = "D0001", units = 300 } = {}) {
  const row = Array(20).fill("");
  row[0] = code;
  row[1] = section;
  row[2] = subject;
  row[4] = String(units);
  row[11] = "1-3 pm F";
  row[12] = "Lecture";
  row[13] = "AB4-R005";
  row[18] = "33";
  row[19] = instructor;
  return row;
}

function rawLoad({ rows = [], sections = { 1: "BSIT 1A" }, subjects = {}, instructors = {} } = {}) {
  return { list: rows, sectionDict: sections, subjectDict: subjects, instDict: instructors };
}

function normalizedRow({
  code = "IT 101",
  title = "Introduction to Computing",
  section = "BSIT 1A",
  classCodeValue = "D0001",
  units = "3.00",
  lectureHours = 2,
  laboratoryHours = 0,
  day = "Friday",
  start = "1:00 PM",
  end = "3:00 PM",
  room = "AB4-R005",
  type = "Lecture",
} = {}) {
  return {
    subjectCode: code,
    subjectName: title,
    subjectUnits: units,
    sectionCode: section,
    classCode: classCodeValue,
    classSize: "33",
    lectureHours,
    laboratoryHours,
    classDuration: lectureHours + laboratoryHours,
    lectureUnits: lectureHours > 0 ? units : "0.00",
    laboratoryUnits: laboratoryHours > 0 ? units : "0.00",
    loadUnits: String((lectureHours + laboratoryHours) * Number(units)),
    classSchedules: [{ type, day, start, end, room }],
  };
}

function fakeClient({
  faculties = FACULTIES,
  loads = {},
  academicYear = { periodCode: "26-1", periodName: "First Semester, 2026 - 2027" },
} = {}) {
  const loadCalls = [];
  return {
    loadCalls,
    request: async (path) => {
      if (path === "/academic-year") return academicYear;
      throw new Error(`Unexpected SIAS request ${path}`);
    },
    getFaculties: async () => faculties,
    // The RPA path uses normalized loads. Existing fixtures are legacy raw
    // payloads, which the service still reads; both go through this method.
    getSubjectLoad: async (args) => {
      loadCalls.push(args);
      const { instructor } = args;
      const result = loads[instructor];
      if (result instanceof Error) throw result;
      return (
        result ??
        rawLoad({
          instructors: { [instructor]: { Code: instructor, Name: "Unknown" } },
        })
      );
    },
    getSubjectLoadRaw: async (_args) => {
      throw new Error("RPA must not call /subject-load/raw");
    },
  };
}

function fakeDb({
  courses = [],
  users = USERS,
  placements = [],
  programs = PROGRAMS,
  mappings = [],
  systemSettings = { academicYear: "2026-2027", semester: "1st Semester" },
  siasConfig = {},
} = {}) {
  let config = {
    enabled: false,
    cronExpression: "0 2 * * 0",
    scopeCodes: [],
    scopePeriod: null,
    scopeDiscoveredAt: null,
    ...siasConfig,
  };
  const calls = {
    courseCreates: [],
    courseUpdates: [],
    rosterUpdates: [],
    classComponentDeletes: [],
    classComponentCreates: [],
    placementCreates: [],
    placementUpdates: [],
    placementDeletes: [],
    snapshotDeletes: [],
    snapshotCreates: [],
    catalogCreates: [],
    audits: [],
    statuses: [],
    rawExecutions: [],
    userQueries: 0,
  };
  const facultyRows = [];
  const snapshotRows = [];
  let nextId = 1;
  const db = {
    user: {
      findMany: async () => {
        calls.userQueries += 1;
        return users.map((user) => ({ ...user }));
      },
      findUnique: async ({ where }) => users.find((user) => user.id === where.id) ?? null,
    },
    program: { findMany: async () => programs.map((program) => ({ ...program })) },
    electiveMapping: {
      findMany: async ({ where } = {}) =>
        mappings
          .filter(
            (mapping) =>
              !where?.periodCode || mapping.periodCode === where.periodCode,
          )
          .map((mapping) => ({ ...mapping })),
    },
    systemSettings: { findUnique: async () => systemSettings },
    courses: {
      findMany: async () => courses.map((course) => ({ ...course })),
      findFirst: async ({ where } = {}) => {
        const equals = where?.courseCode?.equals;
        if (!equals) return null;
        const target = String(equals).trim().toLowerCase();
        return (
          courses.find(
            (course) =>
              String(course.courseCode ?? "").trim().toLowerCase() === target,
          ) ?? null
        );
      },
      create: async ({ data }) => {
        calls.courseCreates.push(data);
        const created = { id: `new-${nextId++}`, ...data };
        courses.push(created);
        return created;
      },
      update: async ({ where, data }) => {
        calls.courseUpdates.push({ where, data });
        const course = courses.find((row) => row.id === where.id);
        Object.assign(course, data);
        return course;
      },
    },
    programCourseCatalog: {
      createMany: async ({ data }) => {
        calls.catalogCreates.push(...data);
        return { count: data.length };
      },
    },
    programCourse: {
      findMany: async ({ where }) => {
        const courseIds = where?.courseId?.in;
        const programIds = where?.programId?.in;
        return placements
          .filter(
            (placement) =>
              (!courseIds || courseIds.includes(placement.courseId)) &&
              (!programIds || programIds.includes(placement.programId)),
          )
          .map((placement) => {
            const course = courses.find((row) => row.id === placement.courseId);
            const program = programs.find((row) => row.id === placement.programId);
            return {
              ...placement,
              course: course
                ? { courseCode: course.courseCode, title: course.title }
                : undefined,
              program: program ? { name: program.name } : undefined,
              instructors: (placement.instructors ?? []).map((user) => {
                const known = users.find((row) => row.id === user.id);
                return {
                  id: user.id,
                  name: known?.name ?? user.name ?? null,
                  siasInstructorCode:
                    known?.siasInstructorCode ?? user.siasInstructorCode ?? null,
                };
              }),
            };
          });
      },
      deleteMany: async ({ where }) => {
        calls.placementDeletes.push({ where });
        const ids = where?.id?.in ?? [];
        const before = placements.length;
        for (let index = placements.length - 1; index >= 0; index -= 1) {
          if (ids.includes(placements[index].id)) placements.splice(index, 1);
        }
        return { count: before - placements.length };
      },
      create: async ({ data }) => {
        calls.placementCreates.push(data);
        const created = { id: `placement-${nextId++}`, ...data, instructors: [] };
        placements.push(created);
        return created;
      },
      update: async ({ where, data }) => {
        if (data.instructors?.connect) {
          calls.rosterUpdates.push({ where, data });
          const placement = placements.find((row) => row.id === where.id);
          if (placement) {
            placement.instructors = [
              ...(placement.instructors ?? []),
              ...data.instructors.connect.map((user) => ({ id: user.id })),
            ];
          }
          return placement ?? { id: where.id, instructors: [] };
        }
        calls.placementUpdates.push({ where, data });
        const placement = placements.find((row) => row.id === where.id);
        if (placement) Object.assign(placement, data);
        return placement ?? { id: where.id, ...data };
      },
    },
    siasFaculty: {
      findFirst: async ({ where }) => {
        const faculty = FACULTIES.find((row) => row.facultyCode === where.code);
        return faculty ? { code: faculty.facultyCode, name: faculty.facultyName } : null;
      },
      upsert: async ({ where, create, update }) => {
        const existing = facultyRows.find(
          (row) => row.siasFacultyId === where.siasFacultyId,
        );
        if (existing) Object.assign(existing, update);
        else facultyRows.push({ id: `f-${facultyRows.length + 1}`, ...create });
        return existing ?? facultyRows.at(-1);
      },
      findMany: async () => facultyRows.map((row) => ({ ...row })),
      count: async () => facultyRows.length,
    },
    siasSyncConfig: {
      upsert: async ({ update, create }) => {
        config = { ...config, ...create, ...update };
        calls.statuses.push(update);
        return { ...config };
      },
      findUnique: async () => ({ ...config }),
    },
    classComponent: {
      deleteMany: async ({ where }) => {
        calls.classComponentDeletes.push(where);
        return { count: 1 };
      },
      createMany: async ({ data }) => {
        calls.classComponentCreates.push(...data);
        return { count: data.length };
      },
    },
    courseLoadSnapshot: {
      deleteMany: async ({ where }) => {
        calls.snapshotDeletes.push(where);
        const periodCode = where?.periodCode;
        const programIds = where?.programId?.in;
        const keys = where?.OR?.map(
          (entry) => `${entry.programId}|${entry.courseId}`,
        );
        const before = snapshotRows.length;
        for (let index = snapshotRows.length - 1; index >= 0; index -= 1) {
          const row = snapshotRows[index];
          const matchesPeriod = !periodCode || row.periodCode === periodCode;
          const matchesPrograms =
            !programIds || programIds.includes(row.programId);
          const matchesKeys =
            !keys || keys.includes(`${row.programId}|${row.courseId}`);
          if (matchesPeriod && matchesPrograms && matchesKeys) {
            snapshotRows.splice(index, 1);
          }
        }
        return { count: before - snapshotRows.length };
      },
      create: async ({ data }) => {
        calls.snapshotCreates.push(data);
        const { instructors, ...row } = data;
        const created = {
          id: `snapshot-${nextId++}`,
          ...row,
          instructors: (instructors?.create ?? []).map((instructor) => ({
            id: `snapshot-instructor-${nextId++}`,
            ...instructor,
          })),
        };
        snapshotRows.push(created);
        return created;
      },
    },
    auditLog: {
      create: async ({ data }) => {
        calls.audits.push(data);
        return data;
      },
    },
    $executeRawUnsafe: async (sql) => {
      calls.rawExecutions.push(sql);
      return 0;
    },
    $transaction: async (callback) => callback(db),
  };
  return { db, calls, facultyRows, courses, placements, snapshotRows };
}

const COMMON_LOAD = {
  AZZLER: rawLoad({
    rows: [
      loadRow(),
      loadRow({
        subject: "102",
        code: "D0002",
        section: "2",
        instructor: "2",
        units: 300,
      }),
    ],
    sections: { 1: "BSIT 1A", 2: "BSIT 1A" },
    subjects: {
      101: { Code: "IT 101", Name: "Introduction to Computing" },
      102: { Code: "CS 101", Name: "Discrete Mathematics" },
    },
    instructors: {
      1: { Code: "AZZLER", Name: "Azzler, Ana" },
      2: { Code: "LORCA", Name: "Lorca, John Ryan B." },
    },
  }),
  LORCA: rawLoad({
    instructors: { 2: { Code: "LORCA", Name: "Lorca, John Ryan B." } },
  }),
  SERVICE: rawLoad({
    instructors: { 3: { Code: "SERVICE", Name: "Service Account" } },
  }),
};

function run(overrides = {}) {
  const dbOverrides = { ...(overrides.db ?? {}) };
  if (overrides.users) dbOverrides.users = overrides.users;
  const { db, calls, facultyRows, courses, placements, snapshotRows } = fakeDb(dbOverrides);
  const client = fakeClient({
    faculties: overrides.faculties ?? FACULTIES,
    loads: overrides.loads ?? COMMON_LOAD,
  });
  return {
    db,
    calls,
    facultyRows,
    courses,
    placements,
    snapshotRows,
    client,
    report: runRpaSync({
      period: "26-1",
      department: "CCS",
      level: "college",
      client,
      prismaClient: db,
      retryDelayMs: 0,
      ...overrides.options,
    }),
  };
}

test("faculty cache upserts the roster without touching users", async () => {
  const { db, calls, facultyRows } = fakeDb();
  const duplicate = [
    ...FACULTIES,
    { facultyId: "4", facultyCode: "AZZLER", facultyName: "Another Azzler", departmentCode: "CCS" },
  ];
  const result = await syncFacultyCache({
    client: fakeClient({ faculties: duplicate }),
    prismaClient: db,
  });

  assert.equal(result.fetched, duplicate.length);
  assert.equal(result.cached, duplicate.length);
  assert.equal("linkedUsers" in result, false);
  assert.equal(facultyRows.length, duplicate.length);
  assert.ok(facultyRows.every((row) => !("userId" in row)));
  assert.ok(result.lastSyncedAt instanceof Date);
  // No User rows are read or created for the 1,521-person roster.
  assert.equal(calls.userQueries, 0);
  assert.equal(typeof db.user.create, "undefined");
});

test("course matching prefers the SIAS alias and reports duplicate-code ambiguity", () => {
  const courses = [
    { id: "a", courseCode: "AA 1", siasCourseCode: "ZZ 1", title: "Computing" },
    { id: "b", courseCode: "IT 101", siasCourseCode: null, title: "Intro to Computing" },
    { id: "c", courseCode: "IT 101", siasCourseCode: null, title: "Other" },
  ];

  assert.equal(matchCourse({ code: "ZZ 1", title: "Computing" }, courses).course.id, "a");
  assert.equal(matchCourse({ code: "IT 101", title: "Intro to Computing" }, courses).course.id, "b");
  const ambiguous = matchCourse({ code: "IT 101", title: "Unknown" }, courses);
  assert.equal(ambiguous.reason, "ambiguous");
  assert.deepEqual(ambiguous.candidates.sort(), ["b", "c"]);
});

test("duplicate aliases are ambiguous instead of guessing", () => {
  const courses = [
    { id: "a", courseCode: "AA 1", siasCourseCode: "IT 101", title: "One" },
    { id: "b", courseCode: "BB 1", siasCourseCode: "IT 101", title: "Two" },
  ];
  const result = matchCourse({ code: "IT 101", title: "One" }, courses);
  assert.equal(result.reason, "ambiguous");
  assert.equal(result.course, undefined);
});

test("elective mappings rewrite only the mapped program's slot", () => {
  const rows = [
    {
      subject: "ELECT 1B",
      subjectTitle: "Elective 1",
      section: "BSIT 3A",
      instructorCode: "ARBAJA",
    },
    {
      subject: "ELECT 1B",
      subjectTitle: "Elective 1",
      section: "BSIS 3A",
      instructorCode: "VENCENT",
    },
    { subject: "IT 211", subjectTitle: "HCI", section: "BSIT 3A" },
  ];
  const courses = [
    { id: "c-elect", courseCode: "ELECT 1B", title: "Elective 1", units: 3 },
    { id: "c-web", courseCode: "IT 3999", title: "Web Systems", units: 3 },
  ];
  const programs = [
    { id: "BSIT", name: "IT" },
    { id: "BSIS", name: "IS" },
  ];

  const result = applyElectiveMappings({
    subjectRows: rows,
    mappings: [
      {
        programId: "BSIT",
        periodCode: "26-1",
        siasCode: "ELECT 1B",
        courseId: "c-web",
      },
    ],
    courses,
    programs,
  });

  assert.equal(result.applied, 1);
  assert.deepEqual(result.replacedPlacements, [
    { programId: "BSIT", courseId: "c-elect" },
  ]);
  assert.equal(result.rows[0].subject, "IT 3999");
  assert.equal(result.rows[0].subjectTitle, "Web Systems");
  assert.equal(result.rows[0].mappedCourseId, "c-web");
  assert.equal(result.rows[0].instructorCode, "ARBAJA");
  assert.equal(result.rows[1].subject, "ELECT 1B");
  assert.equal(result.rows[2].subject, "IT 211");
});

test("a mapped course id wins over duplicate course codes", () => {
  const courses = [
    { id: "a", courseCode: "IT 3999", title: "Other" },
    { id: "b", courseCode: "IT 3999", title: "Web Systems" },
  ];
  const result = matchCourse(
    { code: "IT 3999", title: "Web Systems", id: "b" },
    courses,
  );
  assert.equal(result.course.id, "b");
  assert.equal(result.matchedBy, "electiveMapping");
});

test("catalog units come from the load rows, not a /subjects/ endpoint", () => {
  const catalog = buildSubjectCatalog([
    rawLoad({
      rows: [loadRow({ units: 300 }), loadRow({ code: "D0002", units: 500 })],
      subjects: { 101: { Code: "IT 101", Name: "Introduction to Computing" } },
    }),
  ]);
  assert.equal(catalog.length, 1);
  assert.equal(catalog[0].units, 5);
});

test("a legacy raw load links the instructor to the placement roster", () => {
  const payload = rawLoad({
    rows: [loadRow({ code: "D0001" })],
    sections: { 1: "BSIT 1A" },
    subjects: { 101: { Code: "IT 101", Name: "Introduction to Computing" } },
    instructors: { 1: { Code: "AZZLER", Name: "Azzler, Ana" } },
  });
  const plan = planRosterLinks({
    subjectRows: readLegacySubjectLoad(payload),
    courses: [
      {
        id: "c-101",
        courseCode: "IT 101",
        title: "Introduction to Computing",
        units: 3,
        siasCourseCode: null,
      },
    ],
    users: [USERS[0]],
    programs: PROGRAMS,
    placements: [
      { id: "p-101", courseId: "c-101", programId: "BSIT", instructors: [] },
    ],
  });

  assert.deepEqual(plan.links, [{ placementId: "p-101", userId: "u-1" }]);
  assert.equal(plan.unrecognizedRows, 0);
});

test("roster links match by unique normalized name when no SIAS code is saved", () => {
  const payload = rawLoad({
    rows: [loadRow({ code: "D0003" })],
    sections: { 1: "BSIT 2A" },
    subjects: { 101: { Code: "IT 101", Name: "Introduction to Computing" } },
    instructors: { 1: { Code: "", Name: "Paguio, Noel V." } },
  });
  const noel = { id: "u-noel", name: "Noel V. Paguio", siasInstructorCode: null };
  const input = {
    subjectRows: readLegacySubjectLoad(payload),
    courses: [
      {
        id: "c-101",
        courseCode: "IT 101",
        title: "Introduction to Computing",
        units: 3,
        siasCourseCode: null,
      },
    ],
    users: [noel],
    programs: PROGRAMS,
    placements: [
      { id: "p-101", courseId: "c-101", programId: "BSIT", instructors: [] },
    ],
  };

  const plan = planRosterLinks(input);
  assert.deepEqual(plan.links, [{ placementId: "p-101", userId: "u-noel" }]);

  // Two accounts with the same normalized name must be reported, not guessed.
  const ambiguous = planRosterLinks({
    ...input,
    users: [noel, { id: "u-noel-2", name: "Noel Paguio", siasInstructorCode: null }],
  });
  assert.equal(ambiguous.links.length, 0);
  assert.equal(ambiguous.unmatchedInstructors[0].reason, "ambiguous_name");
});

test("course units never fall back to SIAS load units", () => {
  const catalog = buildSubjectCatalog([
    { subject: "CCIT 106", subjectTitle: "Application Development", subjectUnits: "3.00", loadUnits: "5.00" },
    { subject: "NO UNIT", subjectTitle: "No unit", loadUnits: "5.00" },
  ]);
  const appDev = catalog.find((row) => row.code === "CCIT 106");
  const noUnit = catalog.find((row) => row.code === "NO UNIT");
  assert.equal(appDev.units, 3);
  assert.equal(noUnit.units, null);
});

test("roster links fall back to first+last when Google has a full middle name", () => {
  const payload = rawLoad({
    rows: [loadRow({ code: "D0003" })],
    sections: { 1: "BSIT 2A" },
    subjects: { 101: { Code: "IT 101", Name: "Introduction to Computing" } },
    instructors: { 1: { Code: "", Name: "Paguio, Noel V." } },
  });
  const noel = {
    id: "u-noel",
    name: "Noel Victor Paguio",
    siasInstructorCode: null,
  };
  const input = {
    subjectRows: readLegacySubjectLoad(payload),
    courses: [
      {
        id: "c-101",
        courseCode: "IT 101",
        title: "Introduction to Computing",
        units: 3,
        siasCourseCode: null,
      },
    ],
    users: [noel],
    programs: PROGRAMS,
    placements: [
      { id: "p-101", courseId: "c-101", programId: "BSIT", instructors: [] },
    ],
  };

  const plan = planRosterLinks(input);
  assert.deepEqual(plan.links, [{ placementId: "p-101", userId: "u-noel" }]);

  const ambiguous = planRosterLinks({
    ...input,
    users: [noel, { id: "u-noel-2", name: "Noel Vincent Paguio", siasInstructorCode: null }],
  });
  assert.equal(ambiguous.links.length, 0);
  assert.equal(ambiguous.unmatchedInstructors[0].reason, "ambiguous_name");
});

test("empty-department faculty is queried when a signed-in user's name matches uniquely", async () => {
  const prianes = {
    facultyId: "4",
    facultyCode: "PRIANES",
    facultyName: "Prianes, Freddie B.",
    departmentCode: "",
    departmentName: "",
  };
  const prianesUser = {
    id: "u-prianes",
    name: "Freddie Prianes",
    siasInstructorCode: null,
  };
  const loads = {
    ...COMMON_LOAD,
    PRIANES: rawLoad({
      rows: [loadRow({ code: "D0004", subject: "103", instructor: "4" })],
      sections: { 1: "BSIT 1A" },
      subjects: {
        103: { Code: "IT 102", Name: "Computer Programming 1" },
      },
      instructors: {
        4: { Code: "PRIANES", Name: "Prianes, Freddie B." },
      },
    }),
  };

  const { report, calls, courses, placements } = run({
    faculties: [...FACULTIES, prianes],
    users: [...USERS, prianesUser],
    loads,
    db: { courses: [] },
  });
  const result = await report;

  assert.equal(result.stats.instructorsQueried, 4); // 2 CCS + SERVICE code + PRIANES name
  assert.equal(result.stats.unmatchedInstructors, 0);
  const it102 = courses.find((course) => course.courseCode === "IT 102");
  const placement = placements.find((row) => row.courseId === it102?.id);
  const link = calls.rosterUpdates.find((row) => row.where.id === placement?.id);
  assert.ok(it102);
  assert.ok(placement);
  assert.deepEqual(link?.data.instructors.connect, [{ id: "u-prianes" }]);
});

test("all-CCS run creates courses, links course rosters, and audits", async () => {
  const { report, calls, courses } = run({
    db: {
      courses: [
        {
          id: "c-101",
          courseCode: "IT 101",
          title: "Old Title",
          units: 3,
          siasCourseCode: null,
          manualOverride: false,
        },
      ],
    },
  });
  const result = await report;

  assert.equal(result.stats.facultyCached, FACULTIES.length);
  assert.equal(result.stats.instructorsQueried, 3); // CCS + linked empty-department
  assert.equal(result.stats.coursesCreated, 1);
  assert.deepEqual(calls.courseCreates[0], {
    courseCode: "CS 101",
    title: "Discrete Mathematics",
    units: 3,
    siasCourseCode: "CS 101",
    manualOverride: false,
    siasSyncedAt: calls.courseCreates[0].siasSyncedAt,
  });
  assert.equal(calls.courseUpdates.length, 1);
  assert.equal(calls.courseUpdates[0].data.title, "Introduction to Computing");
  assert.equal(calls.courseUpdates[0].data.manualOverride, false);

  assert.equal(result.stats.rosterLinks, 2);
  assert.equal(result.stats.rosterLinksAdded, 2);
  assert.equal(result.stats.rostersUpdated, 2);
  assert.equal(calls.rosterUpdates.length, 2);
  assert.deepEqual(
    calls.rosterUpdates.map((row) => row.data.instructors.connect[0].id).sort(),
    ["u-1", "u-2"],
  );
  assert.equal("instructors" in calls.placementCreates[0], false);
  assert.equal(result.fullSnapshot, true);
  assert.equal(calls.audits.length, 1);
  assert.equal(calls.audits[0].action, "SIAS_RPA_SYNC");
  assert.equal(calls.statuses.at(-1).lastStatus, "SUCCESS");
  assert.equal(courses.length, 2);
});

test("a mapped elective places the chosen course and snapshots its title", async () => {
  const { report, calls, snapshotRows } = run({
    loads: {
      AZZLER: [
        normalizedRow({
          code: "ELECT 1B",
          title: "Elective 1",
          section: "BSIT 3A",
          units: "3.00",
        }),
      ],
    },
    db: {
      courses: [
        {
          id: "c-web",
          courseCode: "IT 3999",
          title: "Web Systems",
          units: 3,
          siasCourseCode: null,
          manualOverride: false,
        },
      ],
      mappings: [
        {
          programId: "BSIT",
          periodCode: "26-1",
          siasCode: "ELECT 1B",
          courseId: "c-web",
        },
      ],
    },
  });
  const result = await report;

  assert.equal(result.stats.electiveMappingsApplied, 1);
  assert.equal(result.fullSnapshot, true);
  assert.deepEqual(
    calls.placementCreates.map((placement) => placement.courseId),
    ["c-web"],
  );
  assert.equal(calls.rosterUpdates.length, 1);
  assert.equal(snapshotRows.length, 1);
  assert.equal(snapshotRows[0].courseCode, "IT 3999");
  assert.equal(snapshotRows[0].courseTitle, "Web Systems");
});

test("a scoped run fetches one instructor and leaves other rosters alone", async () => {
  const { report, calls, client, placements } = run({
    db: {
      placements: [
        {
          id: "p-other",
          courseId: "c-other",
          programId: "BSIT",
          instructors: [{ id: "u-2" }],
          yearLevel: [1],
          semester: "1st Semester",
        },
      ],
    },
    options: { instructorCode: "AZZLER", writeStatus: false },
  });
  const result = await report;

  assert.equal(result.scope, "instructor");
  assert.equal(result.instructorCode, "AZZLER");
  assert.equal(result.fullSnapshot, false);
  assert.deepEqual(client.loadCalls.map((call) => call.instructor), ["AZZLER"]);
  assert.equal(result.stats.instructorsQueried, 1);
  assert.equal(
    calls.statuses.some((entry) => "lastStatus" in entry || "lastStats" in entry),
    false,
  );
  assert.equal(calls.rosterUpdates.length, 0);
  assert.deepEqual(placements[0].instructors, [{ id: "u-2" }]);
  assert.equal(calls.placementCreates.length, 0);
  assert.equal(calls.classComponentCreates.length, 0);
});

test("a scoped run ignores same-named accounts when matching", async () => {
  const twin = { id: "u-twin", name: "Ana Azzler", siasInstructorCode: null };
  const { report, calls } = run({
    users: [USERS[0], twin],
    db: {
      courses: [
        { id: "c-it101", courseCode: "IT 101", title: "Introduction to Computing", manualOverride: false },
        { id: "c-cs101", courseCode: "CS 101", title: "Discrete Mathematics", manualOverride: false },
      ],
      placements: [
        { id: "p-it101", courseId: "c-it101", programId: "BSIT", instructors: [], yearLevel: [1], semester: "1st Semester" },
        { id: "p-cs101", courseId: "c-cs101", programId: "BSIT", instructors: [], yearLevel: [1], semester: "1st Semester" },
      ],
    },
    options: {
      instructorCode: "AZZLER",
      instructorUserId: USERS[0].id,
      writeStatus: false,
    },
  });
  const result = await report;

  assert.equal(result.stats.rosterLinks, 1);
  assert.equal(result.stats.rosterLinksAdded, 1);
  assert.equal(result.stats.unmatchedInstructors, 1);
  assert.equal(calls.rosterUpdates.length, 1);
  assert.equal(calls.rosterUpdates[0].where.id, "p-it101");
  assert.deepEqual(calls.rosterUpdates[0].data.instructors.connect, [{ id: USERS[0].id }]);
});

test("a discovered scope replaces the department-wide query", async () => {
  const extra = {
    facultyId: "9",
    facultyCode: "EXTRA",
    facultyName: "Extra, Ed",
    departmentCode: "CCS",
    departmentName: "College of Computer Studies",
  };
  const { report, client } = run({
    faculties: [...FACULTIES, extra],
    db: { siasConfig: { scopeCodes: ["AZZLER"], scopePeriod: "26-1" } },
  });
  const result = await report;
  const queried = [...new Set(client.loadCalls.map((call) => call.instructor))].sort();

  // AZZLER is in the discovered scope; LORCA and SERVICE are linked through
  // accounts. EXTRA is CCS but teaches nothing the scope kept.
  assert.deepEqual(queried, ["AZZLER", "LORCA", "SERVICE"]);
  assert.equal(result.scopeSource, "discovered");
  assert.equal(result.scopePeriod, "26-1");
  assert.equal(result.scopeCodes, 1);
  assert.equal(result.stats.instructorsQueried, 3);
});

test("a stale discovered scope falls back to the department query", async () => {
  const extra = {
    facultyId: "9",
    facultyCode: "EXTRA",
    facultyName: "Extra, Ed",
    departmentCode: "CCS",
    departmentName: "College of Computer Studies",
  };
  const { report, client } = run({
    faculties: [...FACULTIES, extra],
    db: { siasConfig: { scopeCodes: ["AZZLER"], scopePeriod: "26-0" } },
  });
  const result = await report;
  const queried = [...new Set(client.loadCalls.map((call) => call.instructor))].sort();

  assert.deepEqual(queried, ["AZZLER", "EXTRA", "LORCA", "SERVICE"]);
  assert.equal(result.scopeSource, "department");
  assert.equal(result.scopePeriod, null);
});

test("scope discovery keeps only instructors teaching an app program", async () => {
  const faculties = [
    ...FACULTIES,
    {
      facultyId: "10",
      facultyCode: "VENCENT",
      facultyName: "Cortez, Vincent B.",
      departmentCode: null,
      departmentName: null,
    },
    {
      facultyId: "11",
      facultyCode: "EXTRA",
      facultyName: "Extra, Ed",
      departmentCode: "CCS",
      departmentName: "College of Computer Studies",
    },
    {
      facultyId: "12",
      facultyCode: "NSTP 1",
      facultyName: "NSTP 1 Instructor",
      departmentCode: null,
      departmentName: null,
    },
    {
      facultyId: "13",
      facultyCode: "SIR IAN",
      facultyName: "Benitez, Ian P.",
      departmentCode: null,
      departmentName: null,
    },
  ];
  const { db } = fakeDb({
    programs: [...PROGRAMS, { id: "BSIS", name: "Information Systems" }],
  });
  const client = fakeClient({
    faculties,
    loads: {
      ...COMMON_LOAD,
      VENCENT: rawLoad({
        rows: [loadRow({ code: "D0100", instructor: "10" })],
        sections: { 1: "BSIS 2A" },
        subjects: { 101: { Code: "IS 214", Name: "Systems Analysis" } },
        instructors: { 10: { Code: "VENCENT", Name: "Cortez, Vincent B." } },
      }),
      EXTRA: rawLoad({
        rows: [loadRow({ code: "D0101", instructor: "11" })],
        sections: { 1: "BSOA 1A" },
        subjects: { 101: { Code: "OA 101", Name: "Office Administration" } },
        instructors: { 11: { Code: "EXTRA", Name: "Extra, Ed" } },
      }),
      "SIR IAN": rawLoad({
        rows: [loadRow({ code: "D0102", instructor: "13" })],
        sections: { 1: "BSIT 3B" },
        subjects: { 101: { Code: "IT 311", Name: "Networking" } },
        instructors: { 13: { Code: "SIR IAN", Name: "Benitez, Ian P." } },
      }),
    },
  });

  const report = await discoverInstructorScope({
    period: "26-1",
    client,
    prismaClient: db,
    apply: true,
  });

  assert.deepEqual(report.codes, ["AZZLER", "SIR IAN", "VENCENT"]);
  assert.equal(report.queried, 7); // includes NSTP 1, which has no load here
  assert.equal(report.applied, true);

  const config = await db.siasSyncConfig.findUnique();
  assert.deepEqual(config.scopeCodes, ["AZZLER", "SIR IAN", "VENCENT"]);
  assert.equal(config.scopePeriod, "26-1");
  assert.ok(config.scopeDiscoveredAt instanceof Date);
});

function facultyStub(rows) {
  return {
    siasFaculty: {
      findFirst: async ({ where }) =>
        rows.find((row) => row.code === where.code) ?? null,
      findMany: async () => rows,
    },
  };
}

test("the sign-in finder prefers a saved SIAS code", async () => {
  const result = await findSiasFacultyForUser({
    user: { name: "Noel V. Paguio", siasInstructorCode: "AZZLER" },
    prismaClient: facultyStub([{ code: "AZZLER", name: "Paguio, Noel V." }]),
  });

  assert.equal(result.code, "AZZLER");
  assert.equal(result.matchedBy, "siasInstructorCode");
});

test("the sign-in finder falls back to a unique full name", async () => {
  const result = await findSiasFacultyForUser({
    user: { name: "Noel V. Paguio", siasInstructorCode: null },
    prismaClient: facultyStub([{ code: "AZZLER", name: "Paguio, Noel V." }]),
  });

  assert.equal(result.code, "AZZLER");
  assert.equal(result.matchedBy, "name");
});

test("the sign-in finder reports ambiguous names", async () => {
  const result = await findSiasFacultyForUser({
    user: { name: "Noel Paguio", siasInstructorCode: null },
    prismaClient: facultyStub([
      { code: "A", name: "Paguio, Noel V." },
      { code: "B", name: "Paguio, Noel A." },
    ]),
  });

  assert.equal(result.reason, "ambiguous_name");
  assert.deepEqual(result.candidates, ["A", "B"]);
});

test("the sign-in finder reports no match", async () => {
  const result = await findSiasFacultyForUser({
    user: { name: "Unknown Person", siasInstructorCode: null },
    prismaClient: facultyStub([{ code: "AZZLER", name: "Paguio, Noel V." }]),
  });

  assert.equal(result.reason, "not_mapped");
});

test("manual courses are skipped unless the run forces an overwrite", async () => {
  const manualCourse = () => [
    {
      id: "c-101",
      courseCode: "IT 101",
      title: "Curated Title",
      units: 3,
      siasCourseCode: null,
      manualOverride: true,
    },
  ];

  const skipped = run({ db: { courses: manualCourse() } });
  const skippedResult = await skipped.report;
  assert.equal(skippedResult.stats.coursesSkippedManual, 1);
  assert.equal(skipped.calls.courseUpdates.length, 0);

  const forced = run({
    db: { courses: manualCourse() },
    options: { overwriteManualCourses: true },
  });
  const forcedResult = await forced.report;
  assert.equal(forcedResult.stats.coursesUpdated, 1);
  assert.equal(forced.calls.courseUpdates[0].data.manualOverride, false);
  assert.equal(forced.calls.courseUpdates[0].data.title, "Introduction to Computing");
  assert.equal(forced.calls.courseUpdates[0].data.courseCode, undefined);
});

test("a failed instructor fetch keeps manual roster links", async () => {
  const { report, calls, placements } = run({
    db: {
      courses: [
        {
          id: "c-101",
          courseCode: "IT 101",
          title: "Introduction to Computing",
          units: 3,
          manualOverride: false,
        },
      ],
      placements: [
        {
          id: "p-101",
          courseId: "c-101",
          programId: "BSIT",
          instructors: [{ id: "u-2" }],
          yearLevel: [1],
          semester: "1st Semester",
        },
      ],
    },
    loads: {
      ...COMMON_LOAD,
      LORCA: new Error("SIAS unavailable"),
    },
  });
  const result = await report;

  assert.equal(result.stats.failedInstructors, 1);
  assert.equal(result.fullSnapshot, false);
  assert.deepEqual(calls.rosterUpdates[0].data.instructors.connect, [{ id: "u-1" }]);
  assert.deepEqual(placements[0].instructors.map((user) => user.id).sort(), ["u-1", "u-2"]);
  assert.equal(calls.statuses.at(-1).lastStatus, "SUCCESS");
});

test("a partial run keeps placements outside the fetched loads", async () => {
  const { report, calls, placements } = run({
    db: {
      courses: [
        {
          id: "c-101",
          courseCode: "IT 101",
          title: "Introduction to Computing",
          units: 3,
          manualOverride: false,
        },
      ],
      placements: [
        {
          id: "p-old",
          courseId: "c-old",
          programId: "BSIT",
          yearLevel: [3],
          semester: "1st Semester",
        },
      ],
    },
    loads: {
      ...COMMON_LOAD,
      LORCA: new Error("SIAS unavailable"),
    },
  });
  const result = await report;

  assert.equal(result.fullSnapshot, false);
  assert.equal(result.stats.placementsRemoved, 0);
  assert.equal(calls.placementDeletes.length, 0);
  assert.equal(
    placements.some((placement) => placement.id === "p-old"),
    true,
  );
});

test("a partial run removes the generic slot a mapping replaced", async () => {
  const { report, calls, placements } = run({
    db: {
      courses: [
        {
          id: "c-elect",
          courseCode: "ELECT 1B",
          title: "Elective 1",
          units: 3,
          siasCourseCode: "ELECT 1B",
          manualOverride: false,
        },
        {
          id: "c-web",
          courseCode: "IT 3999",
          title: "Web Systems",
          units: 3,
          siasCourseCode: null,
          manualOverride: false,
        },
      ],
      placements: [
        {
          id: "p-elect",
          courseId: "c-elect",
          programId: "BSIT",
          yearLevel: [3],
          semester: "1st Semester",
        },
        {
          id: "p-other",
          courseId: "c-other",
          programId: "BSIT",
          yearLevel: [1],
          semester: "1st Semester",
        },
      ],
      mappings: [
        {
          programId: "BSIT",
          periodCode: "26-1",
          siasCode: "ELECT 1B",
          courseId: "c-web",
        },
      ],
    },
    loads: {
      AZZLER: [
        normalizedRow({
          code: "ELECT 1B",
          title: "Elective 1",
          section: "BSIT 3A",
        }),
      ],
      LORCA: new Error("SIAS unavailable"),
    },
  });
  const result = await report;

  assert.equal(result.fullSnapshot, false);
  assert.equal(result.stats.electiveMappingsApplied, 1);
  assert.equal(calls.placementDeletes.length, 1);
  assert.equal(
    placements.some((placement) => placement.id === "p-elect"),
    false,
  );
  assert.equal(
    placements.some((placement) => placement.id === "p-other"),
    true,
  );
  assert.equal(
    placements.some((placement) => placement.courseId === "c-web"),
    true,
  );
});

test("default period comes from SIAS, and an explicit period wins", async () => {
  const siasClient = fakeClient({ academicYear: { periodCode: "26-1" } });
  const fromSias = run({ options: { period: null, client: siasClient } });
  const result = await fromSias.report;

  // The app term must match the SIAS period.
  assert.equal(result.term.periodCode, "26-1");
  assert.equal(result.term.academicYear, "2026-2027");
  assert.equal(result.term.semester, "1st Semester");
  assert.ok(siasClient.loadCalls.length > 0);
  assert.ok(siasClient.loadCalls.every((call) => call.period === "26-1"));

  const explicitClient = fakeClient({ academicYear: { periodCode: "26-1" } });
  const explicit = run({
    options: { period: "25-2", client: explicitClient },
    db: { systemSettings: { academicYear: "2025-2026", semester: "2nd Semester" } },
  });
  const explicitResult = await explicit.report;
  assert.equal(explicitResult.term.periodCode, "25-2");
  assert.equal(explicitResult.term.semester, "2nd Semester");
  assert.ok(explicitClient.loadCalls.every((call) => call.period === "25-2"));
});

test("a settings term that differs from the SIAS period refuses the run", async () => {
  const { report } = run({
    db: { systemSettings: { academicYear: "2026-2027", semester: "2nd Semester" } },
  });

  await assert.rejects(report, /does not match SIAS period/);
});

test("an unavailable or invalid SIAS academic year fails loudly", async () => {
  const invalid = run({
    options: { period: null, client: fakeClient({ academicYear: { periodCode: "bogus" } }) },
  });
  await assert.rejects(invalid.report, /SIAS did not return a valid period code/);

  const failingClient = {
    ...fakeClient(),
    request: async () => {
      throw new Error("offline");
    },
  };
  const unavailable = run({ options: { period: null, client: failingClient } });
  await assert.rejects(unavailable.report, /Could not read the active period from SIAS/);
});

test("per-instructor loads are not scoped by department", async () => {
  const { report, client } = run();
  await report;

  assert.ok(client.loadCalls.length > 0);
  for (const call of client.loadCalls) {
    assert.equal("department" in call, false);
    assert.equal(typeof call.instructor, "string");
    assert.equal(call.period, "26-1");
    assert.equal(call.level, "college");
  }
});

test("placement rows never carry prerequisites, co-requisites, or rosters", async () => {
  const row = normalizedRow({
    code: "IT 4113",
    title: "Capstone Project 2",
    section: "BSIT 4B",
    classCodeValue: "D0016",
  });
  const { report, calls } = run({
    db: {
      courses: [
        {
          id: "c-4113",
          courseCode: "IT 4113",
          title: "Capstone Project 2",
          units: 3,
          siasCourseCode: null,
          manualOverride: false,
        },
      ],
      programs: [{ id: "BSIT", name: "Information Technology" }],
    },
    loads: { AZZLER: [row], LORCA: [], SERVICE: [] },
  });
  await report;

  assert.equal(calls.placementCreates.length, 1);
  const data = calls.placementCreates[0];
  assert.equal("prerequisites" in data, false);
  assert.equal("corequisites" in data, false);
  assert.equal("instructors" in data, false);
});

test("normalized load builds the catalog and links the placement roster", async () => {
  const { report, calls, courses, placements } = run({
    loads: { AZZLER: [normalizedRow()], LORCA: [], SERVICE: [] },
  });
  const result = await report;

  assert.equal(result.stats.catalogSubjects, 1);
  assert.equal(result.stats.coursesCreated, 1);
  assert.equal(courses[0].units, 3);
  assert.equal(result.stats.rosterLinksAdded, 1);
  assert.equal(calls.rosterUpdates.length, 1);

  const placement = placements.find((row) => row.courseId === courses[0].id);
  assert.equal(calls.rosterUpdates[0].where.id, placement?.id);
  assert.equal(calls.rosterUpdates[0].data.instructors.connect[0].id, "u-1");
  assert.equal(result.stats.classComponentsUpdated, 1);
  assert.deepEqual(calls.classComponentCreates, [
    { courseId: courses[0].id, type: "LECTURE", hours: 2 },
  ]);
});

test("lab contact hours write LECTURE and LAB class components", async () => {
  const lab = normalizedRow({
    code: "IT 115",
    title: "Database Systems",
    lectureHours: 2,
    laboratoryHours: 1,
    type: "Lab",
  });
  const { report, calls, courses } = run({
    loads: { AZZLER: [lab], LORCA: [], SERVICE: [] },
  });
  const result = await report;
  const course = courses.find((row) => row.courseCode === "IT 115");

  assert.equal(result.stats.classComponentsUpdated, 2);
  assert.equal(calls.classComponentDeletes.length, 1);
  assert.deepEqual(calls.classComponentCreates, [
    { courseId: course.id, type: "LECTURE", hours: 2 },
    { courseId: course.id, type: "LAB", hours: 1 },
  ]);
});

test("conflicting section hours report a conflict without writing components", async () => {
  const loads = {
    AZZLER: [
      normalizedRow(),
      normalizedRow({ section: "BSIT 1B", classCodeValue: "D0002", lectureHours: 3 }),
    ],
    LORCA: [],
    SERVICE: [],
  };
  const { report, calls } = run({ loads });
  const result = await report;

  assert.equal(result.stats.classComponentConflicts, 1);
  assert.equal(result.classComponentConflicts[0].courseCode, "IT 101");
  assert.equal(result.stats.classComponentsUpdated, 0);
  assert.equal(calls.classComponentCreates.length, 0);
  assert.equal(calls.classComponentDeletes.length, 0);
});

test("manual courses skip class components unless the run forces overwrite", async () => {
  const manualCourse = () => [
    {
      id: "c-101",
      courseCode: "IT 101",
      title: "Curated Title",
      units: 3,
      manualOverride: true,
    },
  ];
  const lab = normalizedRow({ lectureHours: 2, laboratoryHours: 1 });
  const loads = { AZZLER: [lab], LORCA: [], SERVICE: [] };

  const skipped = run({ db: { courses: manualCourse() }, loads });
  const skippedResult = await skipped.report;
  assert.equal(skippedResult.stats.classComponentsSkippedManual, 1);
  assert.equal(skipped.calls.classComponentCreates.length, 0);

  const forced = run({
    db: { courses: manualCourse() },
    loads,
    options: { overwriteManualCourses: true },
  });
  const forcedResult = await forced.report;
  assert.equal(forcedResult.stats.classComponentsUpdated, 2);
  assert.deepEqual(forced.calls.classComponentCreates, [
    { courseId: "c-101", type: "LECTURE", hours: 2 },
    { courseId: "c-101", type: "LAB", hours: 1 },
  ]);
});

test("mock normalized load exposes contact hours and full schedule fields", () => {
  const payload = rawLoad({
    rows: [
      loadRow(),
      loadRow({ code: "D0002", units: 300 }),
      loadRow({ code: "D0003", units: 300, subject: "102" }),
    ],
    subjects: {
      101: { Code: "IT 101", Name: "Introduction to Computing" },
      102: { Code: "CCCS 101", Name: "Introduction to Computing" },
    },
  });
  payload.list[1][12] = "Lab";
  const rows = normalizeLoad(payload);

  // IT 101 is 2 LEC / 3 LAB. A section's "Lab" tag does not zero the lecture.
  assert.equal(rows[0].subjectCode, "IT 101");
  assert.equal(rows[0].subjectUnits, "3");
  assert.equal(rows[0].lectureHours, 2);
  assert.equal(rows[0].laboratoryHours, 3);
  assert.equal(rows[1].lectureHours, 2);
  assert.equal(rows[1].laboratoryHours, 3);
  assert.equal(rows[0].classDuration, 5);
  assert.equal(rows[0].lectureUnits, "2.00");
  assert.equal(rows[0].laboratoryUnits, "1.00");
  assert.equal(rows[0].loadUnits, "5.00");

  // CCCS 101 is also 2 LEC / 3 LAB.
  assert.equal(rows[2].subjectCode, "CCCS 101");
  assert.equal(rows[2].lectureHours, 2);
  assert.equal(rows[2].laboratoryHours, 3);

  assert.equal(rows[0].classSchedules[0].day, "Friday");
  assert.equal(rows[0].classSchedules[0].start, "1:00 PM");
  assert.equal(rows[0].classSchedules[0].end, "3:00 PM");
  assert.equal(rows[0].classSchedules[0].room, "AB4-R005");
});

test("a section places the course in its program plan", () => {
  const plan = planPlacements({
    subjectRows: [
      {
        subject: "IT 4113",
        subjectTitle: "Capstone Project 2",
        section: "BSIT 4B",
        classCode: "D0016",
      },
    ],
    courses: [{ id: "c-4113", courseCode: "IT 4113", title: "Capstone Project 2" }],
    programs: PROGRAMS,
    semester: "1st Semester",
  });

  assert.deepEqual(plan.placements, [
    {
      programId: "BSIT",
      courseId: "c-4113",
      yearLevel: [4],
      semester: "1st Semester",
    },
  ]);
  assert.equal(plan.skipped.length, 0);
  assert.deepEqual(Object.keys(plan).sort(), ["placements", "skipped"]);
});

test("placement year levels union every section of the course", () => {
  const plan = planPlacements({
    subjectRows: [
      {
        subject: "IT 4113",
        subjectTitle: "Capstone Project 2",
        section: "BSIT 2A",
        classCode: "D0001",
      },
      {
        subject: "IT 4113",
        subjectTitle: "Capstone Project 2",
        section: "BSIT 3B",
        classCode: "D0002",
      },
    ],
    courses: [{ id: "c-4113", courseCode: "IT 4113", title: "Capstone Project 2" }],
    programs: PROGRAMS,
    semester: "1st Semester",
  });

  assert.deepEqual(plan.placements[0].yearLevel, [2, 3]);
});

test("a shared course gets one placement per program without guessing", () => {
  const plan = planPlacements({
    subjectRows: [
      { subject: "CS 101", subjectTitle: "Intro", section: "BSIT 1A", classCode: "D0001" },
      { subject: "CS 101", subjectTitle: "Intro", section: "BLIS 2A", classCode: "D0002" },
    ],
    courses: [{ id: "c-101", courseCode: "CS 101", title: "Intro" }],
    programs: [PROGRAMS[0], { id: "BLIS", name: "Library Science" }],
    semester: "1st Semester",
  });

  assert.deepEqual(plan.placements, [
    { programId: "BSIT", courseId: "c-101", yearLevel: [1], semester: "1st Semester" },
    { programId: "BLIS", courseId: "c-101", yearLevel: [2], semester: "1st Semester" },
  ]);
  assert.equal(plan.skipped.length, 0);
});

test("an unknown program is reported, not placed", () => {
  const plan = planPlacements({
    subjectRows: [
      {
        subject: "IT 4113",
        subjectTitle: "Capstone Project 2",
        section: "BSIT 4B",
        classCode: "D0016",
      },
    ],
    courses: [{ id: "c-4113", courseCode: "IT 4113", title: "Capstone Project 2" }],
    programs: [],
    semester: "1st Semester",
  });

  assert.equal(plan.placements.length, 0);
  assert.equal(plan.skipped[0].reason, "unknown_program");
});

test("the sync creates a placement for an offered course", async () => {
  const row = normalizedRow({
    code: "IT 4113",
    title: "Capstone Project 2",
    section: "BSIT 4B",
    classCodeValue: "D0016",
  });
  const { report, calls } = run({
    db: {
      courses: [
        {
          id: "c-4113",
          courseCode: "IT 4113",
          title: "Capstone Project 2",
          units: 3,
          siasCourseCode: null,
          manualOverride: false,
        },
      ],
      programs: [{ id: "BSIT", name: "Information Technology" }],
    },
    loads: { AZZLER: [row], LORCA: [], SERVICE: [] },
  });
  const result = await report;

  assert.equal(result.stats.placementsCreated, 1);
  assert.deepEqual(calls.placementCreates[0], {
    programId: "BSIT",
    courseId: "c-4113",
    yearLevel: [4],
    semester: "1st Semester",
  });
  assert.deepEqual(calls.catalogCreates, [
    { programId: "BSIT", courseId: "c-4113" },
  ]);
});

test("the sync overwrites an existing placement's year and semester", async () => {
  const row = normalizedRow({
    code: "IT 4113",
    title: "Capstone Project 2",
    section: "BSIT 4B",
    classCodeValue: "D0016",
  });
  const { report, calls } = run({
    db: {
      courses: [
        {
          id: "c-4113",
          courseCode: "IT 4113",
          title: "Capstone Project 2",
          units: 3,
          siasCourseCode: null,
          manualOverride: false,
        },
      ],
      programs: [{ id: "BSIT", name: "Information Technology" }],
      placements: [
        {
          id: "p-4113",
          programId: "BSIT",
          courseId: "c-4113",
          yearLevel: [3],
          semester: "2nd Semester",
        },
      ],
    },
    loads: { AZZLER: [row], LORCA: [], SERVICE: [] },
  });
  const result = await report;

  assert.equal(result.stats.placementsUpdated, 1);
  assert.deepEqual(calls.placementUpdates[0], {
    where: { id: "p-4113" },
    data: { yearLevel: [4], semester: "1st Semester" },
  });
});

test("the sync removes placements no longer offered in a covered program", async () => {
  const row = normalizedRow({
    code: "IT 4113",
    title: "Capstone Project 2",
    section: "BSIT 4B",
    classCodeValue: "D0016",
  });
  const { report, calls, placements } = run({
    db: {
      courses: [
        {
          id: "c-4113",
          courseCode: "IT 4113",
          title: "Capstone Project 2",
          units: 3,
          siasCourseCode: null,
          manualOverride: false,
        },
      ],
      programs: [
        { id: "BSIT", name: "Information Technology" },
        { id: "BSCS", name: "Computer Science" },
      ],
      placements: [
        {
          id: "p-old",
          programId: "BSIT",
          courseId: "c-old",
          yearLevel: [3],
          semester: "1st Semester",
        },
        {
          id: "p-other",
          programId: "BSCS",
          courseId: "c-other",
          yearLevel: [1],
          semester: "1st Semester",
        },
      ],
    },
    loads: { AZZLER: [row], LORCA: [], SERVICE: [] },
  });
  const result = await report;

  assert.equal(result.stats.placementsRemoved, 1);
  assert.deepEqual(calls.placementDeletes[0], {
    where: { id: { in: ["p-old"] } },
  });
  assert.equal(
    placements.some((placement) => placement.id === "p-old"),
    false,
  );
  assert.equal(
    placements.some((placement) => placement.id === "p-other"),
    true,
  );
});

test("a full sync replaces the term snapshot with the final placements", async () => {
  const first = run();
  const firstResult = await first.report;

  assert.equal(firstResult.stats.snapshotsCaptured, 2);
  assert.equal(first.snapshotRows.length, 2);
  assert.deepEqual(
    first.snapshotRows.map((row) => row.courseCode).sort(),
    ["CS 101", "IT 101"],
  );
  assert.ok(
    first.snapshotRows.every(
      (row) => row.programName === "Information Technology",
    ),
  );
  const intro = first.snapshotRows.find((row) => row.courseCode === "IT 101");
  assert.deepEqual(
    intro.instructors.map((instructor) => instructor.name),
    ["Ana Azzler"],
  );

  const secondClient = fakeClient({
    loads: { AZZLER: [normalizedRow()], LORCA: [], SERVICE: [] },
  });
  const secondResult = await runRpaSync({
    period: "26-1",
    department: "CCS",
    level: "college",
    client: secondClient,
    prismaClient: first.db,
    retryDelayMs: 0,
  });

  assert.equal(secondResult.stats.snapshotsCaptured, 1);
  assert.equal(first.snapshotRows.length, 1);
  assert.equal(first.snapshotRows[0].courseCode, "IT 101");
});

test("a partial sync keeps snapshot rows it could not fetch", async () => {
  const first = run();
  await first.report;
  assert.equal(first.snapshotRows.length, 2);

  const secondClient = fakeClient({
    loads: {
      AZZLER: new Error("SIAS instructor fetch failed"),
      LORCA: [normalizedRow({ code: "IT 101", title: "Introduction to Computing" })],
      SERVICE: [],
    },
  });
  const secondResult = await runRpaSync({
    period: "26-1",
    department: "CCS",
    level: "college",
    client: secondClient,
    prismaClient: first.db,
    retryDelayMs: 0,
  });

  assert.equal(secondResult.fullSnapshot, false);
  assert.equal(secondResult.stats.failedInstructors, 1);
  assert.equal(secondResult.stats.snapshotsCaptured, 2);
  assert.deepEqual(
    first.snapshotRows.map((row) => row.courseCode).sort(),
    ["CS 101", "IT 101"],
  );
});

test("planCourses reports ambiguity and creates nothing for ambiguous codes", () => {
  const plan = planCourses({
    catalog: [{ code: "IT 101", title: "Unknown", units: 3 }],
    courses: [
      { id: "a", courseCode: "IT 101", title: "One", units: 3, siasCourseCode: null },
      { id: "b", courseCode: "IT 101", title: "Two", units: 3, siasCourseCode: null },
    ],
  });
  assert.equal(plan.coursesToCreate.length, 0);
  assert.equal(plan.ambiguousCourses.length, 1);
  assert.deepEqual(plan.ambiguousCourses[0].candidates, ["a", "b"]);
});

test("a full sync adds SIAS instructors without removing manual roster links", async () => {
  const { report, client, db, calls, placements } = run({
    db: {
      courses: [
        {
          id: "c-101",
          courseCode: "IT 101",
          title: "Introduction to Computing",
          units: 3,
          manualOverride: false,
        },
      ],
      placements: [
        {
          id: "p-101",
          programId: "BSIT",
          courseId: "c-101",
          yearLevel: [1],
          semester: "1st Semester",
          instructors: [{ id: "u-2" }],
        },
      ],
    },
    loads: { AZZLER: [normalizedRow()], LORCA: [], SERVICE: [] },
  });
  const result = await report;

  assert.equal(result.stats.rosterLinks, 1);
  assert.equal(result.stats.rosterLinksAdded, 1);
  assert.equal(result.stats.rostersUpdated, 1);
  assert.deepEqual(calls.rosterUpdates[0].data.instructors.connect, [{ id: "u-1" }]);
  assert.deepEqual(placements[0].instructors.map((user) => user.id).sort(), ["u-1", "u-2"]);

  const again = await runRpaSync({
    period: "26-1",
    department: "CCS",
    client,
    prismaClient: db,
    retryDelayMs: 0,
  });
  assert.equal(again.stats.rosterLinksAdded, 0);
  assert.equal(again.stats.rosterLinksUnchanged, 1);
  assert.equal(again.stats.rostersUnchanged, 1);
  assert.deepEqual(placements[0].instructors.map((user) => user.id).sort(), ["u-1", "u-2"]);
});

test("an unmatched SIAS instructor writes no roster link and is reported", async () => {
  const { report, calls, snapshotRows } = run({
    users: [USERS[1], USERS[2]],
    loads: { AZZLER: [normalizedRow()], LORCA: [], SERVICE: [] },
  });
  const result = await report;

  assert.equal(result.stats.rosterLinks, 0);
  assert.equal(result.stats.unmatchedInstructors, 1);
  assert.equal(result.unmatchedInstructors[0].code, "AZZLER");
  assert.equal(result.unmatchedInstructors[0].reason, "not_mapped");
  assert.equal(calls.rosterUpdates.length, 0);

  // History keeps the SIAS name even without an app account to link.
  assert.equal(snapshotRows.length, 1);
  assert.deepEqual(
    snapshotRows[0].instructors.map((instructor) => [
      instructor.name,
      instructor.siasCode,
      instructor.userId,
    ]),
    [["Azzler, Ana", "AZZLER", null]],
  );
});

test("first sign-in adds only that instructor to their course rosters", async () => {
  const { db, calls, placements } = fakeDb({
    courses: [
      {
        id: "c-it101",
        courseCode: "IT 101",
        title: "Introduction to Computing",
        units: 3,
        manualOverride: false,
      },
      {
        id: "c-cs101",
        courseCode: "CS 101",
        title: "Discrete Mathematics",
        units: 3,
        manualOverride: false,
      },
    ],
    placements: [
      {
        id: "p-it101",
        programId: "BSIT",
        courseId: "c-it101",
        yearLevel: [1],
        semester: "1st Semester",
        instructors: [{ id: "u-2" }],
      },
    ],
  });
  const client = fakeClient({ loads: { AZZLER: [normalizedRow()] } });
  const result = await runInstructorSync({ userId: "u-1", client, prismaClient: db });

  assert.equal(result.matched, true);
  assert.equal(result.code, "AZZLER");
  assert.equal(result.rosterLinksAdded, 1);
  assert.deepEqual(client.loadCalls.map((call) => call.instructor), ["AZZLER"]);
  assert.deepEqual(calls.rosterUpdates[0].data.instructors.connect, [{ id: "u-1" }]);
  assert.deepEqual(placements[0].instructors.map((user) => user.id).sort(), ["u-1", "u-2"]);
  assert.equal(calls.placementCreates.length, 0);
  assert.equal(calls.classComponentCreates.length, 0);
  assert.equal(calls.statuses.length, 0);
});

test("writeRpaSync acquires the advisory lock once and skips duplicate course codes", async () => {
  const existingRow = {
    id: "c-existing",
    courseCode: "IT 101",
    title: "Existing Title",
    manualOverride: false,
  };
  let createCalls = 0;
  const rawSql = [];
  const tx = {
    $executeRawUnsafe: async (sql) => {
      rawSql.push(sql);
      return 0;
    },
    courses: {
      findFirst: async ({ where }) => {
        assert.equal(where.courseCode.mode, "insensitive");
        assert.equal(where.courseCode.equals, "IT 101");
        return existingRow;
      },
      create: async () => {
        createCalls += 1;
        throw new Error("courses.create should not be called for duplicate code");
      },
    },
    programCourse: {
      findMany: async () => [],
    },
    auditLog: {
      create: async ({ data }) => data,
    },
  };

  const stats = {
    coursesCreated: 0,
    coursesUpdated: 0,
    duplicateCourses: 0,
    placementsSkipped: 0,
    classComponentConflicts: 0,
    classComponentsSkippedManual: 0,
    rosterLinks: 0,
    unmatchedInstructors: 0,
    unmatchedSubjects: 0,
    unrecognizedRows: 0,
    rosterLinksUnchanged: 0,
    rostersUnchanged: 0,
    rosterLinksAdded: 0,
    rostersUpdated: 0,
  };

  const result = await writeRpaSync(tx, {
    scoped: true,
    coursePlan: {
      coursesToCreate: [
        {
          courseCode: " IT 101 ",
          title: "Introduction to Computing",
          units: 3,
          siasCourseCode: "IT 101",
          manualOverride: false,
          siasSyncedAt: new Date(),
        },
      ],
      courseUpdates: [],
      ambiguousCourses: [],
    },
    courses: [],
    placementRows: [],
    programs: PROGRAMS,
    settings: { academicYear: "2026-2027", semester: "1st Semester" },
    term: { periodCode: "26-1", academicYear: "2026-2027", semester: "1st Semester" },
    electivePlan: { replacedPlacements: [] },
    subjectRows: [],
    overwriteManualCourses: false,
    fullSnapshot: false,
    stats,
    matchableUsers: USERS,
    syncedAt: new Date(),
    failures: [],
    actorId: null,
    codes: ["AZZLER"],
  });

  assert.equal(rawSql.length, 1);
  assert.match(rawSql[0], /pg_advisory_xact_lock\(hashtext\('sias-rpa-sync'\)\)/);
  assert.equal(createCalls, 0);
  assert.equal(stats.coursesCreated, 0);
  assert.equal(stats.duplicateCourses, 1);
  assert.deepEqual(result.duplicateCourses, [
    {
      code: " IT 101 ",
      title: "Introduction to Computing",
      existingId: "c-existing",
      existingTitle: "Existing Title",
    },
  ]);
});

test("runRpaSync includes duplicateCourses in report and stats when courses.findFirst finds a match", async () => {
  const { db, calls } = fakeDb({ courses: [] });
  const existingRow = {
    id: "c-dup",
    courseCode: "IT 101",
    title: "Different Title",
    manualOverride: false,
  };
  db.courses.findFirst = async () => existingRow;
  const client = fakeClient({ loads: { AZZLER: [normalizedRow()] } });

  const report = await runRpaSync({
    client,
    prismaClient: db,
    retryDelayMs: 0,
    writeStatus: false,
  });

  assert.equal(calls.courseCreates.length, 0);
  assert.equal(report.stats.coursesCreated, 0);
  assert.equal(report.stats.duplicateCourses, 1);
  assert.equal(report.duplicateCourses.length, 1);
  assert.equal(report.duplicateCourses[0].code, "IT 101");
  assert.equal(report.duplicateCourses[0].existingId, "c-dup");
});

test("planCourses returns coursesSkippedManualList with skipped manual-override courses", () => {
  const plan = planCourses({
    catalog: [
      { code: "IT 101", title: "New Title", units: 3 },
      { code: "IT 102", title: "Data Structures", units: 3 },
    ],
    courses: [
      {
        id: "c-manual",
        courseCode: "IT 101",
        title: "Manual Title",
        units: 3,
        siasCourseCode: "IT 101",
        manualOverride: true,
      },
      {
        id: "c-auto",
        courseCode: "IT 102",
        title: "Data Structures",
        units: 3,
        siasCourseCode: "IT 102",
        manualOverride: false,
      },
    ],
    overwriteManualCourses: false,
  });

  assert.equal(plan.coursesSkippedManual, 1);
  assert.deepEqual(plan.coursesSkippedManualList, [
    {
      id: "c-manual",
      courseCode: "IT 101",
      title: "Manual Title",
    },
  ]);
});

test("writeRpaSync preserves existing manualOverride, courseCode, and title on same-title duplicate attach", async () => {
  const existingRow = {
    id: "c-manual-existing",
    courseCode: "IT 101",
    title: "Introduction to Computing",
    manualOverride: true,
  };
  let classComponentDeletes = 0;
  let classComponentCreates = 0;
  const tx = {
    $executeRawUnsafe: async () => 0,
    courses: {
      findFirst: async ({ where }) => {
        assert.equal(where.courseCode.equals, "it 101");
        assert.equal(where.courseCode.mode, "insensitive");
        return existingRow;
      },
      create: async () => {
        throw new Error("courses.create should not be called for same-title duplicate");
      },
    },
    programCourse: {
      findMany: async () => [],
    },
    classComponent: {
      deleteMany: async () => {
        classComponentDeletes += 1;
      },
      createMany: async () => {
        classComponentCreates += 1;
      },
    },
    auditLog: {
      create: async ({ data }) => data,
    },
  };

  const courses = [];
  const stats = {
    coursesCreated: 0,
    coursesUpdated: 0,
    duplicateCourses: 0,
    placementsSkipped: 0,
    classComponentConflicts: 0,
    classComponentsSkippedManual: 0,
    classComponentsUpdated: 0,
    rosterLinks: 0,
    unmatchedInstructors: 0,
    unmatchedSubjects: 0,
    unrecognizedRows: 0,
    rosterLinksUnchanged: 0,
    rostersUnchanged: 0,
    rosterLinksAdded: 0,
    rostersUpdated: 0,
  };

  await writeRpaSync(tx, {
    scoped: false,
    coursePlan: {
      coursesToCreate: [
        {
          courseCode: " it 101 ",
          title: "  introduction to computing  ",
          units: 3,
          siasCourseCode: "IT 101",
          manualOverride: false,
          siasSyncedAt: new Date(),
        },
      ],
      courseUpdates: [],
      ambiguousCourses: [],
    },
    courses,
    placementRows: [],
    programs: PROGRAMS,
    settings: { academicYear: "2026-2027", semester: "1st Semester" },
    term: { periodCode: "26-1", academicYear: "2026-2027", semester: "1st Semester" },
    electivePlan: { replacedPlacements: [] },
    subjectRows: [
      {
        subject: "IT 101",
        subjectTitle: "Introduction to Computing",
        lectureHours: 2,
        laboratoryHours: 3,
      },
    ],
    overwriteManualCourses: false,
    fullSnapshot: false,
    stats,
    matchableUsers: USERS,
    syncedAt: new Date(),
    failures: [],
    actorId: null,
    codes: ["AZZLER"],
  });

  assert.equal(classComponentDeletes, 0);
  assert.equal(classComponentCreates, 0);
  assert.equal(stats.classComponentsSkippedManual, 1);
  assert.equal(courses.length, 1);
  assert.equal(courses[0].id, "c-manual-existing");
  assert.equal(courses[0].courseCode, "IT 101");
  assert.equal(courses[0].title, "Introduction to Computing");
  assert.equal(courses[0].manualOverride, true);
});

test("runRpaSync rejects concurrent full syncs with status 409, allows scoped syncs, and resets guard after failure", async () => {
  let rejectPeriod;
  const blockedPeriodPromise = new Promise((_, reject) => {
    rejectPeriod = reject;
  });

  const { db } = fakeDb({ courses: [] });
  const blockingClient = {
    ...fakeClient({ loads: { AZZLER: [normalizedRow()] } }),
    request: async (path) => {
      if (path === "/academic-year") return blockedPeriodPromise;
      throw new Error(`Unexpected SIAS request ${path}`);
    },
  };

  const firstRun = runRpaSync({
    client: blockingClient,
    prismaClient: db,
    retryDelayMs: 0,
    writeStatus: false,
  });

  await assert.rejects(
    () =>
      runRpaSync({
        client: fakeClient({ loads: { AZZLER: [normalizedRow()] } }),
        prismaClient: db,
        retryDelayMs: 0,
        writeStatus: false,
      }),
    (err) => {
      assert.match(err.message, /A SIAS sync is already running\./);
      assert.equal(err.status, 409);
      return true;
    },
  );

  // Scoped instructor syncs bypass the full-sync in-flight guard.
  const scopedReport = await runRpaSync({
    instructorCode: "AZZLER",
    instructorUserId: "u-azzler",
    client: fakeClient({ loads: { AZZLER: [normalizedRow()] } }),
    prismaClient: fakeDb({ courses: [] }).db,
    retryDelayMs: 0,
    writeStatus: false,
  });
  assert.equal(scopedReport.scope, "instructor");

  rejectPeriod(new Error("SIAS unavailable"));
  await assert.rejects(() => firstRun, /SIAS unavailable/);

  // Guard resets in finally after failure, so a subsequent full sync succeeds.
  const recoveryReport = await runRpaSync({
    client: fakeClient({ loads: { AZZLER: [normalizedRow()] } }),
    prismaClient: fakeDb({ courses: [] }).db,
    retryDelayMs: 0,
    writeStatus: false,
  });
  assert.equal(recoveryReport.scope, "department");
});
