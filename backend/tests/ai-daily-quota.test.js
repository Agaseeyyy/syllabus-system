"use strict";

// Unit coverage for the daily quota / token ledger. Every database edge is a
// stub: no live queries, no writes to real user data, no model calls.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

/** Load a module with only its `../../shared/lib/db` import replaced. */
function loadWithPrisma(modulePath, prisma) {
  const resolved = require.resolve(modulePath);
  const original = Module._load;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === resolved && request === "../../shared/lib/db") return { prisma };
    return original.call(this, request, parent, ...args);
  };
  delete require.cache[resolved];
  try {
    return require(resolved);
  } finally {
    Module._load = original;
    delete require.cache[resolved];
  }
}

function fakePrisma(options = {}) {
  const calls = { raw: [], executeRaw: [], create: [], update: [] };
  return {
    calls,
    aiConfig: {
      findUnique: options.findConfig ?? (async () => ({ dailyGenerationLimit: options.limit ?? 15 })),
      upsert: async (args) => { calls.upsert = args; return args; },
    },
    aiGenerationQuota: {
      findUnique: options.findQuota ?? (async () => ({ count: options.currentCount ?? 15 })),
    },
    aiGenerationUsage: {
      findFirst: options.findActive ?? (async () => options.active ?? null),
      create: options.createUsage ?? (async ({ data }) => {
        calls.create.push(data);
        return { id: `usage-${calls.create.length}` };
      }),
      update: options.updateUsage ?? (async (args) => { calls.update.push(args); return args; }),
      updateMany: options.updateMany ?? (async (args) => { calls.updateMany = args; return { count: 1 }; }),
      findMany: options.findUsage ?? (async (args) => {
        calls.findManyArgs = args;
        return options.usageRows ?? [];
      }),
    },
    $queryRaw: options.queryRaw ?? (async (strings, ...values) => {
      calls.raw.push({ sql: strings.join("?"), values });
      return options.reserveRows ?? [{ count: 1 }];
    }),
    $executeRaw: options.executeRaw ?? (async (strings, ...values) => {
      calls.executeRaw.push({ sql: strings.join("?"), values });
      return 1;
    }),
  };
}

const QUOTA_PATH = "../src/modules/ai/quota";

test("manilaDayKey and nextManilaMidnight follow the UTC+8 calendar day", async () => {
  const quota = loadWithPrisma(QUOTA_PATH, fakePrisma());
  assert.equal(quota.manilaDayKey(new Date("2026-12-05T15:59:59.000Z")), "2026-12-05");
  assert.equal(quota.manilaDayKey(new Date("2026-12-05T16:00:00.000Z")), "2026-12-06");
  assert.equal(quota.manilaDayKey(new Date("2026-12-05T00:30:00.000Z")), "2026-12-05");
  assert.equal(
    quota.nextManilaMidnight(new Date("2026-12-05T15:59:59.000Z")).toISOString(),
    "2026-12-05T16:00:00.000Z",
  );
  assert.equal(
    quota.nextManilaMidnight(new Date("2026-12-05T16:00:00.000Z")).toISOString(),
    "2026-12-06T16:00:00.000Z",
  );
  assert.equal(quota.MANILA_TIME_ZONE, "Asia/Manila");
  assert.equal(quota.DEFAULT_DAILY_LIMIT, 15);
  assert.equal(quota.ACTIVE_JOB_TTL_MS, 30 * 60 * 1000);
});

test("getDailyLimit uses the DB value, falls back to 15, and clamps out-of-range values", async () => {
  const stored = loadWithPrisma(QUOTA_PATH, fakePrisma({ limit: 25 }));
  assert.equal(await stored.getDailyLimit(), 25);

  const missing = loadWithPrisma(QUOTA_PATH, fakePrisma({ findConfig: async () => null }));
  assert.equal(await missing.getDailyLimit(), 15);

  const outOfRange = loadWithPrisma(QUOTA_PATH, fakePrisma({ limit: 5000 }));
  assert.equal(await outOfRange.getDailyLimit(), 15);

  const failing = loadWithPrisma(QUOTA_PATH, fakePrisma({
    findConfig: async () => { throw new Error("db down"); },
  }));
  assert.equal(await failing.getDailyLimit(), 15);
});

test("admitGeneration reserves a slot and reports the daily key and reset", async () => {
  const prisma = fakePrisma({ reserveRows: [{ count: 4 }] });
  const quota = loadWithPrisma(QUOTA_PATH, prisma);
  const result = await quota.admitGeneration({
    userId: "u1", role: "INSTRUCTOR", syllabusId: "syl-1", requestId: "req-1",
  });

  assert.equal(result.allowed, true);
  assert.equal(result.reserved, true);
  assert.equal(result.used, 4);
  assert.equal(result.limit, 15);
  assert.equal(result.usageId, "usage-1");
  assert.match(result.dayKey, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(result.resetAt, /T00:00:00\.000Z$|^2026-/);
  assert.equal(prisma.calls.raw.length, 1);
  assert.match(prisma.calls.raw[0].sql, /ON CONFLICT \("userId", "dayKey"\)/);
  assert.match(prisma.calls.raw[0].sql, /"count" < \?/);
  assert.ok(prisma.calls.raw[0].values.includes(15), "the effective limit is bound as the reservation ceiling");
  assert.deepEqual(prisma.calls.create[0], {
    userId: "u1", syllabusId: "syl-1", requestId: "req-1", jobId: null,
    feature: "syllabus_generation", status: "RUNNING",
  }, "the RUNNING row exists inside the lock before any job is created");
});

test("admitGeneration denies at the limit without creating a job", async () => {
  const prisma = fakePrisma({ reserveRows: [], currentCount: 15 });
  const quota = loadWithPrisma(QUOTA_PATH, prisma);
  const result = await quota.admitGeneration({ userId: "u2", role: "INSTRUCTOR" });

  assert.deepEqual(
    { allowed: result.allowed, reason: result.reason, used: result.used, limit: result.limit, reserved: result.reserved },
    { allowed: false, reason: "limit", used: 15, limit: 15, reserved: false },
  );
  assert.ok(result.resetAt);
  assert.equal(prisma.calls.create.length, 0, "a denied admission opens no usage row");
});

test("admins bypass the counter but still fail while a job is active", async () => {
  const bypassPrisma = fakePrisma();
  const quota = loadWithPrisma(QUOTA_PATH, bypassPrisma);
  const allowed = await quota.admitGeneration({ userId: "admin", role: "ADMIN" });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.reserved, false);
  assert.equal(allowed.usageId, "usage-1");
  assert.equal(bypassPrisma.calls.raw.length, 0, "admins never reserve a counter slot");
  assert.equal(bypassPrisma.calls.create[0].jobId, null);

  const busyPrisma = fakePrisma({ active: { id: "usage-active", status: "RUNNING" } });
  const busyQuota = loadWithPrisma(QUOTA_PATH, busyPrisma);
  const denied = await busyQuota.admitGeneration({ userId: "admin", role: "ADMIN" });
  assert.equal(denied.allowed, false);
  assert.equal(denied.reason, "active");
  assert.equal(busyPrisma.calls.raw.length, 0);
  assert.equal(busyPrisma.calls.create.length, 0);
});

test("concurrent same-user admissions yield one allowed and one active", async () => {
  const rows = [];
  let peak = 0;
  let inFlight = 0;
  const prisma = fakePrisma({
    findActive: async ({ where }) => {
      await new Promise((resolve) => setImmediate(resolve));
      return rows.find((row) => row.userId === where.userId && row.status === "RUNNING") ?? null;
    },
    createUsage: async ({ data }) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setImmediate(resolve));
      inFlight -= 1;
      const row = { id: `usage-${rows.length + 1}`, ...data, status: "RUNNING" };
      rows.push(row);
      return { id: row.id };
    },
    queryRaw: async (_strings, ..._values) => [{ count: rows.length + 1 }],
  });
  const quota = loadWithPrisma(QUOTA_PATH, prisma);
  const [first, second] = await Promise.all([
    quota.admitGeneration({ userId: "same", role: "INSTRUCTOR" }),
    quota.admitGeneration({ userId: "same", role: "INSTRUCTOR" }),
  ]);

  assert.equal(first.allowed, true);
  assert.equal(second.allowed, false);
  assert.equal(second.reason, "active");
  assert.equal(rows.length, 1, "only one RUNNING usage row exists");
  assert.equal(peak, 1, "the active check and row insert never overlap");
});

test("active-usage read errors fail closed with a 503", async () => {
  const prisma = fakePrisma({
    findActive: async () => { throw new Error("db down"); },
  });
  const quota = loadWithPrisma(QUOTA_PATH, prisma);
  await assert.rejects(
    () => quota.admitGeneration({ userId: "u-fail", role: "INSTRUCTOR" }),
    (error) => error.status === 503 && /temporarily unavailable/.test(error.message),
  );
  assert.equal(prisma.calls.raw.length, 0, "no counter is charged on a failed active check");
  assert.equal(prisma.calls.create.length, 0, "no usage row is opened on a failed active check");
});

test("releaseQuota decrements only a positive counter and never throws", async () => {
  const prisma = fakePrisma();
  const quota = loadWithPrisma(QUOTA_PATH, prisma);
  await quota.releaseQuota("u3", "2026-12-05");
  assert.equal(prisma.calls.executeRaw.length, 1);
  assert.match(prisma.calls.executeRaw[0].sql, /UPDATE "ai_generation_quota"/);
  assert.match(prisma.calls.executeRaw[0].sql, /"count" > 0/);
  assert.deepEqual(prisma.calls.executeRaw[0].values, ["u3", "2026-12-05"]);

  const failing = fakePrisma({ executeRaw: async () => { throw new Error("db down"); } });
  const failingQuota = loadWithPrisma(QUOTA_PATH, failing);
  await assert.doesNotReject(() => failingQuota.releaseQuota("u3", "2026-12-05"));
});

test("startUsage opens a RUNNING row and finishUsage finalizes tokens without throwing", async () => {
  const prisma = fakePrisma();
  const quota = loadWithPrisma(QUOTA_PATH, prisma);
  const started = await quota.startUsage({
    userId: "u4", syllabusId: "syl", requestId: "req", jobId: "job",
  });
  assert.equal(started.id, "usage-1");
  assert.deepEqual(prisma.calls.create[0], {
    userId: "u4",
    syllabusId: "syl",
    requestId: "req",
    jobId: "job",
    feature: "syllabus_generation",
    status: "RUNNING",
  });

  await quota.finishUsage("usage-1", {
    status: "COMPLETED", inputTokens: 100, outputTokens: 20, totalTokens: 120, modelCalls: 3,
  });
  const args = prisma.calls.update[0];
  assert.equal(args.where.id, "usage-1");
  assert.equal(args.data.status, "COMPLETED");
  assert.equal(args.data.inputTokens, 100);
  assert.equal(args.data.outputTokens, 20);
  assert.equal(args.data.totalTokens, 120);
  assert.equal(args.data.modelCalls, 3);
  assert.ok(args.data.finishedAt instanceof Date);

  const failing = fakePrisma({ update: async () => { throw new Error("db down"); } });
  const failingQuota = loadWithPrisma(QUOTA_PATH, failing);
  await assert.doesNotReject(() => failingQuota.finishUsage("usage-1", { status: "FAILED" }));
  await assert.doesNotReject(() => failingQuota.finishUsage(null, { status: "FAILED" }));
});

test("attachUsageJob links a job id and sweepStaleUsage fails crashed RUNNING rows", async () => {
  const prisma = fakePrisma();
  const quota = loadWithPrisma(QUOTA_PATH, prisma);
  await quota.attachUsageJob("usage-1", "job-1");
  assert.equal(prisma.calls.update[0].where.id, "usage-1");
  assert.equal(prisma.calls.update[0].data.jobId, "job-1");
  await assert.rejects(() => quota.attachUsageJob(null, "job-1"));

  await quota.sweepStaleUsage();
  const args = prisma.calls.updateMany;
  assert.equal(args.where.status, "RUNNING");
  assert.ok(args.where.startedAt.lt.getTime() < Date.now() - 14 * 60 * 1000);
  assert.equal(args.data.status, "FAILED");
  assert.ok(args.data.finishedAt instanceof Date);

  const failing = fakePrisma({ updateMany: async () => { throw new Error("db down"); } });
  const failingQuota = loadWithPrisma(QUOTA_PATH, failing);
  await assert.doesNotReject(() => failingQuota.sweepStaleUsage());
});

test("admissionError maps denials to the exact 429 bodies and ignores admitted requests", async () => {
  const { admissionError } = loadWithPrisma(QUOTA_PATH, fakePrisma());
  assert.equal(admissionError({ allowed: true }), null);

  assert.deepEqual(admissionError({ allowed: false, reason: "active" }), {
    status: 429,
    body: {
      success: false,
      message: "A generation is already running for your account. Wait for it to finish.",
      data: { code: "AI_GENERATION_ACTIVE" },
    },
  });

  assert.deepEqual(admissionError({
    allowed: false, reason: "limit", limit: 15, used: 15, resetAt: "2026-12-06T16:00:00.000Z",
  }), {
    status: 429,
    body: {
      success: false,
      message: "Daily AI generation limit reached (15 per day). Resets at 2026-12-06T16:00:00.000Z.",
      data: {
        code: "AI_DAILY_LIMIT_REACHED",
        limit: 15,
        used: 15,
        resetAt: "2026-12-06T16:00:00.000Z",
      },
    },
  });
});

test("token usage accumulates across nested calls and no-ops outside a job", async () => {
  const { runWithUsage, recordUsage } = require("../src/modules/ai/token-usage-context");
  const store = { inputTokens: 0, outputTokens: 0, totalTokens: 0, modelCalls: 0 };

  await runWithUsage(store, async () => {
    recordUsage({ inputTokens: 10, outputTokens: 5, totalTokens: 15 });
    await Promise.resolve();
    recordUsage({ promptTokens: 7, completionTokens: 3 });
  });

  assert.deepEqual(store, { inputTokens: 17, outputTokens: 8, totalTokens: 25, modelCalls: 2 });

  recordUsage({ inputTokens: 999, outputTokens: 999, totalTokens: 999 });
  assert.deepEqual(store, { inputTokens: 17, outputTokens: 8, totalTokens: 25, modelCalls: 2 });

  const other = { inputTokens: 0, outputTokens: 0, totalTokens: 0, modelCalls: 0 };
  await runWithUsage(other, () => {
    recordUsage(null);
    recordUsage("not an object");
  });
  assert.deepEqual(other, { inputTokens: 0, outputTokens: 0, totalTokens: 0, modelCalls: 0 });
});

test("admin AI config validates the daily limit and exposes its source", async () => {
  const prisma = fakePrisma({ findConfig: async () => ({ dailyGenerationLimit: 20, updatedAt: new Date() }) });
  const service = loadWithPrisma("../src/modules/admin/ai-config.service", prisma);
  const view = await service.get();
  assert.equal(view.dailyGenerationLimit, 20);
  assert.equal(view.source.dailyGenerationLimit, "db");

  for (const invalid of [0, 1001, 7.5, "15", null]) {
    await assert.rejects(
      () => service.update({ dailyGenerationLimit: invalid }),
      (error) => error.status === 400 && /dailyGenerationLimit/.test(error.message),
    );
  }
  await service.update({ dailyGenerationLimit: 30 });
  assert.equal(prisma.calls.upsert.update.dailyGenerationLimit, 30);

  const fallbackService = loadWithPrisma("../src/modules/admin/ai-config.service", fakePrisma({
    findConfig: async () => null,
  }));
  const fallback = await fallbackService.get();
  assert.equal(fallback.dailyGenerationLimit, 15);
  assert.equal(fallback.source.dailyGenerationLimit, "default");
});

test("admin usage service buckets rows with an injected clock and marks admins exempt", async () => {
  const prisma = fakePrisma({
    usageRows: [
      { userId: "u1", inputTokens: 10, outputTokens: 5, totalTokens: 15, modelCalls: 1, startedAt: new Date("2026-12-05T15:00:00.000Z"), user: { name: "Teacher", email: "t@example.test", role: "INSTRUCTOR" } },
      { userId: "u2", inputTokens: 4, outputTokens: 2, totalTokens: 6, modelCalls: 1, startedAt: new Date("2026-12-05T15:30:00.000Z"), user: { name: "Admin", email: "a@example.test", role: "ADMIN" } },
    ],
  });
  const { getUsage } = loadWithPrisma("../src/modules/admin/ai-usage.service", prisma);
  const now = new Date("2026-12-05T15:59:59.000Z"); // Manila 23:59:59, Dec 5
  const result = await getUsage({ days: 7, now });

  assert.equal(result.days, 7);
  assert.equal(result.limit, 15);
  assert.equal(result.resetAt, "2026-12-05T16:00:00.000Z");
  assert.equal(prisma.calls.findManyArgs.where.startedAt.gte.toISOString(), "2026-11-28T16:00:00.000Z");
  assert.equal(result.users.length, 2);
  assert.equal(result.users.find((u) => u.userId === "u2").exempt, true);
  assert.equal(result.users.find((u) => u.userId === "u1").exempt, false);
  assert.equal(result.users.find((u) => u.userId === "u1").totals.inputTokens, 10);
  assert.equal(result.users[0].days[0].requests, 1);
  assert.equal(result.users[0].days[0].dayKey, "2026-12-05");
  assert.equal(result.today.requests, 2);
  await assert.rejects(() => getUsage({ days: 31 }), (error) => error.status === 400);
});

test("admin usage service splits the Asia/Manila 23:59:59 and 00:00:00 boundary", async () => {
  const prisma = fakePrisma({
    usageRows: [
      { userId: "u1", inputTokens: 10, outputTokens: 5, totalTokens: 15, modelCalls: 1, startedAt: new Date("2026-12-05T15:59:59.000Z"), user: { name: "Teacher", email: "t@example.test", role: "INSTRUCTOR" } },
      { userId: "u1", inputTokens: 2, outputTokens: 1, totalTokens: 3, modelCalls: 1, startedAt: new Date("2026-12-05T16:00:00.000Z"), user: { name: "Teacher", email: "t@example.test", role: "INSTRUCTOR" } },
    ],
  });
  const { getUsage } = loadWithPrisma("../src/modules/admin/ai-usage.service", prisma);

  const late = await getUsage({ days: 7, now: new Date("2026-12-05T15:59:59.000Z") });
  assert.equal(late.today.requests, 1, "23:59:59 belongs to the Dec 5 bucket");
  assert.deepEqual(late.users[0].days.map((d) => d.dayKey), ["2026-12-05", "2026-12-06"]);

  const early = await getUsage({ days: 7, now: new Date("2026-12-05T16:00:00.000Z") });
  assert.equal(early.today.requests, 1, "00:00:00 belongs to the Dec 6 bucket");
  assert.equal(early.resetAt, "2026-12-06T16:00:00.000Z");
  assert.equal(early.users[0].today.requests, 1);
});
