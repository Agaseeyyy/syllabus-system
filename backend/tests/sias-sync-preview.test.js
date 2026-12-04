const test = require("node:test");
const assert = require("node:assert/strict");

const {
  putPreview,
  takePreview,
  resetPreviews,
  PREVIEW_TTL_MS,
  MAX_PREVIEWS,
} = require("../src/modules/sias/sync/preview-store");
const {
  buildPreviewReport,
  previewRpaSync,
  applyRpaSyncPreview,
  runRpaSync,
} = require("../src/modules/sias/sync/service");

test.afterEach(() => {
  resetPreviews();
});

test("putPreview and takePreview return the plan once, then throw 410", () => {
  const plan = { id: "plan-1", term: { periodCode: "26-1" } };
  const { token, expiresAt } = putPreview({ actorId: "user-1", plan });

  assert.equal(typeof token, "string");
  assert.ok(token.length > 0);
  assert.ok(!Number.isNaN(Date.parse(expiresAt)));

  const consumed = takePreview({ token, actorId: "user-1" });
  assert.equal(consumed, plan);

  assert.throws(
    () => takePreview({ token, actorId: "user-1" }),
    (err) =>
      err?.status === 410 &&
      err.message === "This sync preview expired. Preview the changes again.",
  );
});

test("takePreview throws 410 when entry is expired", () => {
  const now = 1_700_000_000_000;
  const { token } = putPreview({ actorId: "user-1", plan: { ok: true }, now });

  assert.throws(
    () => takePreview({ token, actorId: "user-1", now: now + PREVIEW_TTL_MS }),
    (err) =>
      err?.status === 410 &&
      err.message === "This sync preview expired. Preview the changes again.",
  );
});

test("putPreview caps stored entries at MAX_PREVIEWS", () => {
  const tokens = [];
  for (let i = 0; i < MAX_PREVIEWS + 2; i += 1) {
    tokens.push(putPreview({ actorId: "user-1", plan: { index: i } }).token);
  }

  assert.throws(
    () => takePreview({ token: tokens[0], actorId: "user-1" }),
    (err) => err?.status === 410,
  );
  assert.deepEqual(takePreview({ token: tokens[MAX_PREVIEWS + 1], actorId: "user-1" }), {
    index: MAX_PREVIEWS + 1,
  });
});

test("putPreview prunes expired entries before evicting a live entry", () => {
  const now = 1_700_000_000_000;
  const live = putPreview({
    actorId: "user-1",
    plan: { live: true },
    now,
    ttlMs: PREVIEW_TTL_MS,
  });

  for (let i = 0; i < MAX_PREVIEWS - 1; i += 1) {
    putPreview({
      actorId: "user-1",
      plan: { expired: i },
      now,
      ttlMs: 1_000,
    });
  }

  const afterPrune = putPreview({
    actorId: "user-1",
    plan: { fresh: true },
    now: now + 1_000,
    ttlMs: PREVIEW_TTL_MS,
  });

  assert.deepEqual(
    takePreview({ token: live.token, actorId: "user-1", now: now + 1_000 }),
    { live: true },
  );
  assert.deepEqual(
    takePreview({ token: afterPrune.token, actorId: "user-1", now: now + 1_000 }),
    { fresh: true },
  );
});

test("takePreview throws 403 on actor mismatch without consuming the token", () => {
  const plan = { id: "plan-owned" };
  const { token } = putPreview({ actorId: "user-1", plan });

  assert.throws(
    () => takePreview({ token, actorId: "user-2" }),
    (err) =>
      err?.status === 403 &&
      err.message === "This sync preview belongs to another user.",
  );

  assert.equal(takePreview({ token, actorId: "user-1" }), plan);
});

test("buildPreviewReport maps creates, updates with previous values, skipped-manual, protected syllabi, and failures", () => {
  const plan = {
    scoped: false,
    department: "CCS",
    level: "college",
    term: { periodCode: "26-1", academicYear: "2026-2027", semester: "1st Semester" },
    fullSnapshot: false,
    scopeFresh: true,
    scopePeriod: "26-1",
    scopeCodes: 12,
    courses: [
      { id: "c-1", courseCode: "IT 101", title: "Old Intro", units: 2 },
      { id: "c-2", courseCode: "IT 102", title: "Manual Course", units: 3 },
    ],
    coursePlan: {
      coursesToCreate: [
        {
          courseCode: "IT 103",
          title: "New Course",
          units: 3,
          siasCourseCode: "IT 103",
          manualOverride: false,
          siasSyncedAt: new Date("2026-12-04T00:00:00.000Z"),
        },
      ],
      courseUpdates: [
        {
          id: "c-1",
          title: "Introduction to Computing",
          units: 3,
          manualOverride: false,
          siasSyncedAt: new Date("2026-12-04T00:00:00.000Z"),
        },
      ],
      coursesSkippedManualList: [
        { id: "c-2", courseCode: "IT 102", title: "Manual Course" },
      ],
      coursesUnchanged: 4,
      ambiguousCourses: [{ code: "IT 999", title: "Ambiguous", candidates: ["a", "b"] }],
    },
    stats: {
      term: "26-1",
      facultyCached: 10,
      instructorsQueried: 2,
      failedInstructors: 1,
      coursesCreated: 0,
      coursesUpdated: 0,
      coursesSkippedManual: 1,
      coursesUnchanged: 4,
      ambiguousCourses: 1,
    },
    failures: [{ code: "BAD", error: "Timeout" }],
  };

  const protectedSyllabusRows = [
    {
      id: "syl-1",
      courseId: "c-1",
      status: "APPROVED",
      academicYear: "2026-2027",
      semester: "1st Semester",
    },
    {
      id: "syl-2",
      courseId: "c-1",
      status: "PENDING",
      academicYear: "2026-2027",
      semester: "2nd Semester",
    },
  ];

  const report = buildPreviewReport({
    plan,
    protectedSyllabusRows,
    token: "tok-123",
    expiresAt: "2026-12-04T00:10:00.000Z",
  });

  assert.equal(report.mode, "preview");
  assert.equal(report.token, "tok-123");
  assert.equal(report.expiresAt, "2026-12-04T00:10:00.000Z");
  assert.equal(report.scopeSource, "discovered");
  assert.equal(report.scopePeriod, "26-1");
  assert.equal(report.scopeCodes, 12);
  assert.deepEqual(report.coursesToCreate, [
    { courseCode: "IT 103", title: "New Course", units: 3 },
  ]);
  assert.deepEqual(report.coursesToUpdate, [
    {
      id: "c-1",
      courseCode: "IT 101",
      title: "Introduction to Computing",
      units: 3,
      previousTitle: "Old Intro",
      previousUnits: 2,
    },
  ]);
  assert.deepEqual(report.coursesSkippedManual, [
    { id: "c-2", courseCode: "IT 102", title: "Manual Course" },
  ]);
  assert.deepEqual(report.protectedSyllabi, [
    {
      courseId: "c-1",
      courseCode: "IT 101",
      syllabi: [
        {
          id: "syl-1",
          status: "APPROVED",
          academicYear: "2026-2027",
          semester: "1st Semester",
        },
        {
          id: "syl-2",
          status: "PENDING",
          academicYear: "2026-2027",
          semester: "2nd Semester",
        },
      ],
    },
  ]);
  assert.deepEqual(report.failedInstructors, [{ code: "BAD", error: "Timeout" }]);
  assert.equal(report.stats.coursesCreated, 1);
  assert.equal(report.stats.coursesUpdated, 1);
  assert.equal(report.stats.coursesSkippedManual, 1);
  assert.equal(report.stats.protectedSyllabi, 1);
});

test("previewRpaSync fails with clear message when SIAS faculty cache is empty", async () => {
  const client = {
    request: async () => ({ periodCode: "26-1" }),
    getFaculties: async () => {
      throw new Error("preview must not refresh faculty cache");
    },
  };
  const prismaClient = {
    siasSyncConfig: { findUnique: async () => ({ scopeCodes: [], scopePeriod: null }) },
    siasFaculty: { count: async () => 0 },
  };

  await assert.rejects(
    () => previewRpaSync({ actorId: "user-1", client, prismaClient }),
    /The SIAS faculty cache is empty\. Run a sync or scope discovery first\./,
  );
});

test("previewRpaSync builds preview without writing status and applyRpaSyncPreview consumes token once", async () => {
  let getFacultiesCalls = 0;
  let getSubjectLoadCalls = 0;
  let statusWrites = 0;
  let txCalls = 0;

  const client = {
    request: async (path) => {
      if (path === "/academic-year") return { periodCode: "26-1" };
      throw new Error(`Unexpected path ${path}`);
    },
    getFaculties: async () => {
      getFacultiesCalls += 1;
      return [];
    },
    getSubjectLoad: async () => {
      getSubjectLoadCalls += 1;
      return {
        data: [
          {
            subjectCode: "IT 101",
            subjectName: "Introduction to Computing",
            subjectUnits: "3.00",
            sectionCode: "BSIT 1A",
            classCode: "D0001",
            lectureHours: 2,
            laboratoryHours: 0,
            classSchedules: [{ type: "Lecture", day: "Friday", start: "1:00 PM", end: "3:00 PM", room: "R1" }],
          },
        ],
      };
    },
  };

  const coursesStore = [
    {
      id: "c-1",
      courseCode: "IT 101",
      title: "Old Title",
      units: 2,
      siasCourseCode: "IT 101",
      manualOverride: false,
      siasSyncedAt: null,
    },
  ];

  const prismaClient = {
    siasSyncConfig: {
      findUnique: async () => ({ scopeCodes: [], scopePeriod: null }),
      upsert: async () => {
        statusWrites += 1;
        return {};
      },
    },
    siasFaculty: {
      count: async () => 1,
      findMany: async () => [
        { code: "AZZLER", name: "Azzler, Ana", departmentCode: "CCS" },
      ],
    },
    user: {
      findMany: async () => [
        { id: "u-1", name: "Ana Azzler", siasInstructorCode: "AZZLER" },
      ],
    },
    courses: {
      findMany: async () => coursesStore.map((c) => ({ ...c })),
    },
    program: {
      findMany: async () => [{ id: "BSIT", name: "Information Technology" }],
    },
    systemSettings: {
      findUnique: async () => ({
        academicYear: "2026-2027",
        semester: "1st Semester",
      }),
    },
    electiveMapping: {
      findMany: async () => [],
    },
    syllabus: {
      findMany: async () => [
        {
          id: "syl-1",
          courseId: "c-1",
          status: "APPROVED",
          academicYear: "2026-2027",
          semester: "1st Semester",
        },
      ],
    },
    $transaction: async (fn) => {
      txCalls += 1;
      const tx = {
        $executeRawUnsafe: async () => 0,
        courses: {
          findFirst: async () => null,
          create: async ({ data }) => ({ id: "c-new", ...data }),
          update: async ({ where, data }) => ({ id: where.id, ...data }),
        },
        programCourse: {
          findMany: async () => [],
          create: async ({ data }) => ({ id: "pc-1", ...data }),
          update: async ({ where, data }) => ({ id: where.id, ...data }),
        },
        programCourseCatalog: {
          createMany: async () => ({ count: 0 }),
        },
        classComponent: {
          deleteMany: async () => ({ count: 0 }),
          createMany: async () => ({ count: 0 }),
        },
        siasCourseLoadSnapshot: {
          deleteMany: async () => ({ count: 0 }),
          createMany: async () => ({ count: 0 }),
        },
        auditLog: {
          create: async () => ({ id: "audit-1" }),
        },
      };
      return fn(tx);
    },
  };

  const preview = await previewRpaSync({
    actorId: "actor-1",
    client,
    prismaClient,
    retryDelayMs: 0,
  });

  assert.equal(getFacultiesCalls, 0);
  assert.equal(getSubjectLoadCalls, 1);
  assert.equal(statusWrites, 0);
  assert.equal(txCalls, 0);
  assert.equal(preview.mode, "preview");
  assert.equal(preview.coursesToUpdate.length, 1);
  assert.equal(preview.coursesToUpdate[0].previousTitle, "Old Title");
  assert.equal(preview.protectedSyllabi.length, 1);

  const report = await applyRpaSyncPreview({
    token: preview.token,
    actorId: "actor-1",
    prismaClient,
  });

  assert.equal(getSubjectLoadCalls, 1);
  assert.equal(txCalls, 1);
  assert.equal(statusWrites, 1);
  assert.equal(report.mode, "apply");
  assert.equal(report.stats.coursesUpdated, 1);

  await assert.rejects(
    () =>
      applyRpaSyncPreview({
        token: preview.token,
        actorId: "actor-1",
        prismaClient,
      }),
    (err) => err?.status === 410,
  );
  assert.equal(txCalls, 1);
});

test("applyRpaSyncPreview shares syncInFlight lock without burning token on 409 and does not block scoped syncs", async () => {
  const client = {
    request: async (path) => {
      if (path === "/academic-year") return { periodCode: "26-1" };
      throw new Error(`Unexpected path ${path}`);
    },
    getFaculties: async () => [],
    getSubjectLoad: async () => ({
      data: [
        {
          subjectCode: "IT 101",
          subjectName: "Introduction to Computing",
          subjectUnits: "3.00",
          sectionCode: "BSIT 1A",
          classCode: "D0001",
          lectureHours: 2,
          laboratoryHours: 0,
          classSchedules: [
            { type: "Lecture", day: "Friday", start: "1:00 PM", end: "3:00 PM", room: "R1" },
          ],
        },
      ],
    }),
  };

  function makePrismaClient(onTxStart) {
    return {
      siasSyncConfig: {
        findUnique: async () => ({ scopeCodes: [], scopePeriod: null }),
        upsert: async () => ({}),
      },
      siasFaculty: {
        count: async () => 1,
        findMany: async () => [
          { code: "AZZLER", name: "Azzler, Ana", departmentCode: "CCS" },
        ],
      },
      user: {
        findMany: async () => [
          { id: "u-1", name: "Ana Azzler", siasInstructorCode: "AZZLER" },
        ],
      },
      courses: {
        findMany: async () => [
          {
            id: "c-1",
            courseCode: "IT 101",
            title: "Old Title",
            units: 2,
            siasCourseCode: "IT 101",
            manualOverride: false,
            siasSyncedAt: null,
          },
        ],
      },
      program: {
        findMany: async () => [{ id: "BSIT", name: "Information Technology" }],
      },
      systemSettings: {
        findUnique: async () => ({
          academicYear: "2026-2027",
          semester: "1st Semester",
        }),
      },
      electiveMapping: {
        findMany: async () => [],
      },
      syllabus: {
        findMany: async () => [],
      },
      $transaction: async (fn) => {
        if (onTxStart) await onTxStart();
        const tx = {
          $executeRawUnsafe: async () => 0,
          courses: {
            findFirst: async () => null,
            create: async ({ data }) => ({ id: "c-new", ...data }),
            update: async ({ where, data }) => ({ id: where.id, ...data }),
          },
          programCourse: {
            findMany: async () => [],
            create: async ({ data }) => ({ id: "pc-1", ...data }),
            update: async ({ where, data }) => ({ id: where.id, ...data }),
          },
          programCourseCatalog: {
            createMany: async () => ({ count: 0 }),
          },
          classComponent: {
            deleteMany: async () => ({ count: 0 }),
            createMany: async () => ({ count: 0 }),
          },
          siasCourseLoadSnapshot: {
            deleteMany: async () => ({ count: 0 }),
            createMany: async () => ({ count: 0 }),
          },
          auditLog: {
            create: async () => ({ id: "audit-1" }),
          },
        };
        return fn(tx);
      },
    };
  }

  const fastPrisma = makePrismaClient();
  const preview1 = await previewRpaSync({
    actorId: "actor-1",
    client,
    prismaClient: fastPrisma,
    retryDelayMs: 0,
  });
  const preview2 = await previewRpaSync({
    actorId: "actor-1",
    client,
    prismaClient: fastPrisma,
    retryDelayMs: 0,
  });

  let releaseTx;
  let markTxStarted;
  const txStarted = new Promise((resolve) => {
    markTxStarted = resolve;
  });
  const txGate = new Promise((resolve) => {
    releaseTx = resolve;
  });
  const slowPrisma = makePrismaClient(async () => {
    markTxStarted();
    await txGate;
  });

  const firstApplyPromise = applyRpaSyncPreview({
    token: preview1.token,
    actorId: "actor-1",
    prismaClient: slowPrisma,
  });

  try {
    await txStarted;

    await assert.rejects(
      () =>
        applyRpaSyncPreview({
          token: preview2.token,
          actorId: "actor-1",
          prismaClient: fastPrisma,
        }),
      (err) => err?.status === 409 && err.message === "A SIAS sync is already running.",
    );

    await assert.rejects(
      () =>
        runRpaSync({
          client,
          prismaClient: fastPrisma,
          retryDelayMs: 0,
        }),
      (err) => err?.status === 409 && err.message === "A SIAS sync is already running.",
    );

    const scopedReport = await runRpaSync({
      instructorCode: "AZZLER",
      instructorUserId: "u-1",
      refreshFaculty: false,
      client,
      prismaClient: fastPrisma,
      retryDelayMs: 0,
    });
    assert.equal(scopedReport.mode, "apply");
    assert.equal(scopedReport.stats.instructorsQueried, 1);
  } finally {
    releaseTx();
  }

  const firstReport = await firstApplyPromise;
  assert.equal(firstReport.mode, "apply");

  const secondReport = await applyRpaSyncPreview({
    token: preview2.token,
    actorId: "actor-1",
    prismaClient: fastPrisma,
  });
  assert.equal(secondReport.mode, "apply");
});

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

async function withStubbedController(serviceStubs, fn) {
  const controllerPath = require.resolve("../src/modules/sias/controller");
  const servicePath = require.resolve("../src/modules/sias/sync/service");
  const statusPath = require.resolve("../src/modules/sias/sync/status");
  const prevController = require.cache[controllerPath];
  const prevService = require.cache[servicePath];
  const prevStatus = require.cache[statusPath];

  delete require.cache[controllerPath];
  if (serviceStubs) {
    require.cache[servicePath] = {
      id: servicePath,
      filename: servicePath,
      loaded: true,
      exports: serviceStubs,
    };
  } else {
    delete require.cache[servicePath];
    require.cache[statusPath] = {
      id: statusPath,
      filename: statusPath,
      loaded: true,
      exports: {
        recordStatus: async () => {},
        getRpaSyncStatus: async () => ({}),
      },
    };
  }

  try {
    const controller = require(controllerPath);
    return await fn(controller);
  } finally {
    delete require.cache[controllerPath];
    if (prevController) require.cache[controllerPath] = prevController;
    if (prevService) require.cache[servicePath] = prevService;
    else delete require.cache[servicePath];
    if (prevStatus) require.cache[statusPath] = prevStatus;
    else delete require.cache[statusPath];
  }
}

test("controller applySync returns 400 when token is missing or blank", async () => {
  let called = false;
  await withStubbedController(
    {
      runRpaSync: async () => {},
      previewRpaSync: async () => {},
      applyRpaSyncPreview: async () => {
        called = true;
      },
    },
    async ({ applySync }) => {
      for (const body of [{}, { token: "   " }, { token: 123 }]) {
        const res = createMockRes();
        let nextErr = null;
        await applySync({ body, user: { id: "u-1" } }, res, (err) => {
          nextErr = err;
        });
        assert.equal(nextErr, null);
        assert.equal(res.statusCode, 400);
        assert.deepEqual(res.body, {
          ok: false,
          error: "A sync preview token is required.",
        });
      }
      assert.equal(called, false);
    },
  );
});

test("controller previewSync and runSyncNow return 403 when non-admin sets overwriteManualCourses", async () => {
  let called = false;
  await withStubbedController(
    {
      runRpaSync: async () => {
        called = true;
      },
      previewRpaSync: async () => {
        called = true;
      },
      applyRpaSyncPreview: async () => {},
    },
    async ({ previewSync, runSyncNow }) => {
      for (const handler of [previewSync, runSyncNow]) {
        const res = createMockRes();
        let nextErr = null;
        await handler(
          { body: { overwriteManualCourses: true }, user: { id: "u-1", role: "INSTRUCTOR" } },
          res,
          (err) => {
            nextErr = err;
          },
        );
        assert.equal(nextErr, null);
        assert.equal(res.statusCode, 403);
        assert.deepEqual(res.body, {
          ok: false,
          error: "Only administrators can overwrite manual course edits.",
        });
      }
      assert.equal(called, false);
    },
  );
});

test("controller applySync maps 403 foreign token and 410 expired token", async () => {
  await withStubbedController(
    {
      runRpaSync: async () => {},
      previewRpaSync: async () => {},
      applyRpaSyncPreview: async ({ token }) => {
        const err = new Error(
          token === "foreign"
            ? "This sync preview belongs to another user."
            : "This sync preview expired. Preview the changes again.",
        );
        err.status = token === "foreign" ? 403 : 410;
        throw err;
      },
    },
    async ({ applySync }) => {
      const res403 = createMockRes();
      await applySync({ body: { token: "foreign" }, user: { id: "u-2" } }, res403, () => {});
      assert.equal(res403.statusCode, 403);
      assert.deepEqual(res403.body, {
        ok: false,
        error: "This sync preview belongs to another user.",
      });

      const res410 = createMockRes();
      await applySync({ body: { token: "expired" }, user: { id: "u-1" } }, res410, () => {});
      assert.equal(res410.statusCode, 410);
      assert.deepEqual(res410.body, {
        ok: false,
        error: "This sync preview expired. Preview the changes again.",
      });
    },
  );
});

test("controller applySync and runSyncNow map in-flight errors to 409", async () => {
  const inFlightError = () => {
    const err = new Error("A SIAS sync is already running.");
    err.status = 409;
    return err;
  };
  await withStubbedController(
    {
      runRpaSync: async () => {
        throw inFlightError();
      },
      previewRpaSync: async () => {},
      applyRpaSyncPreview: async () => {
        throw inFlightError();
      },
    },
    async ({ applySync, runSyncNow }) => {
      const resApply = createMockRes();
      await applySync({ body: { token: "tok-1" }, user: { id: "u-1" } }, resApply, () => {});
      assert.equal(resApply.statusCode, 409);
      assert.deepEqual(resApply.body, {
        ok: false,
        error: "A SIAS sync is already running.",
      });

      const resRun = createMockRes();
      await runSyncNow({ body: {}, user: { id: "u-1", role: "ADMIN" } }, resRun, () => {});
      assert.equal(resRun.statusCode, 409);
      assert.deepEqual(resRun.body, {
        ok: false,
        error: "A SIAS sync is already running.",
      });
    },
  );
});

test("controller previewSync and runSyncNow map unconfigured SIAS to 503", async () => {
  const savedEnv = {
    SIAS_API_BASE_URL: process.env.SIAS_API_BASE_URL,
    SIAS_API_USERNAME: process.env.SIAS_API_USERNAME,
    SIAS_API_PASSWORD: process.env.SIAS_API_PASSWORD,
  };
  delete process.env.SIAS_API_BASE_URL;
  delete process.env.SIAS_API_USERNAME;
  delete process.env.SIAS_API_PASSWORD;

  try {
    await withStubbedController(null, async ({ previewSync, runSyncNow }) => {
      for (const handler of [previewSync, runSyncNow]) {
        const res = createMockRes();
        let nextErr = null;
        await handler(
          { body: {}, user: { id: "u-1", role: "ADMIN" } },
          res,
          (err) => {
            nextErr = err;
          },
        );
        assert.equal(nextErr, null);
        assert.equal(res.statusCode, 503);
        assert.equal(res.body.ok, false);
        assert.match(res.body.error, /^SIAS is not configured\./);
      }
    });
  } finally {
    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  }
});

test("controller previewSync maps empty SIAS faculty cache error to 400", async () => {
  const message = "The SIAS faculty cache is empty. Run a sync or scope discovery first.";
  await withStubbedController(
    {
      runRpaSync: async () => {},
      previewRpaSync: async () => {
        throw new Error(message);
      },
      applyRpaSyncPreview: async () => {},
    },
    async ({ previewSync }) => {
      const res = createMockRes();
      let nextErr = null;
      await previewSync(
        { body: {}, user: { id: "u-1", role: "ADMIN" } },
        res,
        (err) => {
          nextErr = err;
        },
      );
      assert.equal(nextErr, null);
      assert.equal(res.statusCode, 400);
      assert.deepEqual(res.body, {
        ok: false,
        error: message,
      });
    },
  );
});
