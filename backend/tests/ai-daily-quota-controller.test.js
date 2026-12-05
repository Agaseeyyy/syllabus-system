"use strict";

// Controller-level admission regression: real quota.js, real ai.controller.js
// and real jobStore; only the database and the generation service are faked.
// The interleaving (slow first usage insert, fast second read) is the one the
// reviewer reproduced when the row was created after admitGeneration returned.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");

const BACKEND = path.resolve(__dirname, "..");
const QUOTA_PATH = require.resolve(path.join(BACKEND, "src/modules/ai/quota.js"));
const CONTROLLER_PATH = require.resolve(path.join(BACKEND, "src/modules/ai/ai.controller.js"));
const JOB_STORE_PATH = require.resolve(path.join(BACKEND, "src/modules/ai/jobStore.js"));

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function makeState(options = {}) {
  return {
    quota: options.quota ?? 0,
    usages: [],
    usageCreates: 0,
    jobCreates: 0,
    events: [],
  };
}

function makePrisma(state, options = {}) {
  return {
    aiConfig: { findUnique: async () => ({ dailyGenerationLimit: options.limit ?? 15 }) },
    aiGenerationQuota: { findUnique: async () => ({ count: state.quota }) },
    aiGenerationUsage: {
      findFirst: async ({ where }) => {
        await delay(2);
        return state.usages.find((row) => row.userId === where.userId &&
          row.status === "RUNNING" && row.startedAt >= where.startedAt.gte) ?? null;
      },
      create: async ({ data }) => {
        state.usageCreates += 1;
        await delay(state.usageCreates === 1 ? 25 : 2);
        const row = {
          id: `usage-${state.usageCreates}`,
          ...data,
          status: "RUNNING",
          startedAt: new Date(),
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          modelCalls: 0,
        };
        state.usages.push(row);
        return { id: row.id };
      },
      update: async ({ where, data }) => {
        const row = state.usages.find((item) => item.id === where.id);
        if (row) Object.assign(row, data);
        state.events.push(data.status ? `usage:${data.status}` : "usage:attach");
        return row ?? { id: where.id };
      },
      updateMany: async () => ({ count: 0 }),
      findMany: async () => [],
    },
    $queryRaw: async (_strings, ...values) => {
      await delay(2);
      const limit = values[values.length - 1];
      if (state.quota < limit) {
        state.quota += 1;
        return [{ count: state.quota }];
      }
      return [];
    },
    $executeRaw: async () => {
      if (state.quota > 0) state.quota -= 1;
      return 1;
    },
  };
}

function loadController(state, prisma) {
  const service = {
    generateSyllabusSuggestion: async () => {
      await delay(20);
      return {};
    },
  };
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    const parentFile = parent?.filename ?? "";
    if (request === "../../shared/lib/db" && parentFile === QUOTA_PATH) return { prisma };
    if (request === "./ai.service" && parentFile === CONTROLLER_PATH) return service;
    return originalLoad.call(this, request, parent, ...args);
  };
  for (const modulePath of [QUOTA_PATH, CONTROLLER_PATH, JOB_STORE_PATH]) {
    delete require.cache[modulePath];
  }
  try {
    const controller = require(CONTROLLER_PATH);
    const jobStore = require(JOB_STORE_PATH);
    const createJob = jobStore.createJob;
    const updateJob = jobStore.updateJob;
    jobStore.createJob = (params) => {
      state.jobCreates += 1;
      return createJob(params);
    };
    jobStore.updateJob = (id, patch) => {
      if (patch.status === "done" || patch.status === "failed") state.events.push(`job:${patch.status}`);
      return updateJob(id, patch);
    };
    return { controller, jobStore };
  } finally {
    Module._load = originalLoad;
  }
}

function request(body, user = { id: "user-1", role: "INSTRUCTOR" }) {
  return { body, user, ip: "127.0.0.1" };
}

function response() {
  const out = { statusCode: null, body: null };
  const res = {
    status(code) { out.statusCode = code; return res; },
    json(payload) { out.body = payload; return res; },
  };
  return { res, out };
}

test("two concurrent submissions for one user produce one 202 and one AI_GENERATION_ACTIVE 429", async () => {
  const state = makeState();
  const { controller } = loadController(state, makePrisma(state));
  const a = response();
  const b = response();
  const next = (error) => { throw error; };

  await Promise.all([
    controller.generateSyllabusSuggestion(request({ courseId: "c1", requestId: "rA" }), a.res, next),
    controller.generateSyllabusSuggestion(request({ courseId: "c1", requestId: "rB" }), b.res, next),
  ]);

  assert.deepEqual([a.out.statusCode, b.out.statusCode].sort(), [202, 429]);
  const denied = a.out.statusCode === 429 ? a.out : b.out;
  const accepted = a.out.statusCode === 202 ? a.out : b.out;
  assert.equal(denied.body.data.code, "AI_GENERATION_ACTIVE");
  assert.match(denied.body.message, /already running/);
  assert.equal(state.jobCreates, 1, "only one job was created");
  assert.equal(state.usageCreates, 1, "only one usage row was opened");
  assert.equal(state.usages.filter((row) => row.status === "RUNNING").length, 1);
  assert.equal(state.quota, 1, "only one counter slot was charged");

  await delay(80); // let the accepted job finalize
  assert.equal(state.usages[0].status, "COMPLETED");
  assert.equal(state.usages[0].jobId, accepted.body.jobId);
  const finalizeIndex = state.events.indexOf("usage:COMPLETED");
  const terminalIndex = state.events.indexOf("job:done");
  assert.ok(finalizeIndex >= 0 && terminalIndex >= 0 && finalizeIndex < terminalIndex,
    "the usage ledger is finalized before the terminal job status");
});

test("a limit-denied admission creates no job and no usage row", async () => {
  const state = makeState({ quota: 15 });
  const { controller } = loadController(state, makePrisma(state));
  const { res, out } = response();

  await controller.generateSyllabusSuggestion(request({ courseId: "c1" }), res, (error) => { throw error; });

  assert.equal(out.statusCode, 429);
  assert.equal(out.body.data.code, "AI_DAILY_LIMIT_REACHED");
  assert.equal(out.body.data.used, 15);
  assert.equal(state.jobCreates, 0);
  assert.equal(state.usageCreates, 0);
  assert.equal(state.usages.length, 0);
});

test("a createJob failure finalizes the usage row FAILED and releases the slot", async (t) => {
  t.mock.method(console, "error", () => {});
  const state = makeState();
  const { controller, jobStore } = loadController(state, makePrisma(state));
  jobStore.createJob = () => { throw new Error("createJob boom"); };

  let admissionError;
  const { res } = response();
  await controller.generateSyllabusSuggestion(request({ courseId: "c1" }), res, (error) => { admissionError = error; });

  assert.equal(admissionError?.status, 503);
  assert.equal(state.usages.length, 1);
  assert.equal(state.usages[0].status, "FAILED");
  assert.equal(state.quota, 0, "the reserved slot was released");
  assert.equal(state.jobCreates, 0);
});
