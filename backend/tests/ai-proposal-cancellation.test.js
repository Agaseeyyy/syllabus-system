"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("proposal persistence rolls back when cancellation arrives during its database write", async () => {
  const path = require.resolve("../src/modules/ai/generation/proposal-service");
  const controller = new AbortController();
  let committed = false;
  let rolledBack = false;
  const originalLoad = Module._load;
  const cached = require.cache[path];
  let service;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === path && request === "../../../shared/lib/db") return { prisma: {
      $transaction: async work => {
        try {
          await work({ syllabusAiUpdate: { create: async () => { controller.abort(new Error("Generation deadline")); } } });
          committed = true;
        } catch (error) { rolledBack = true; throw error; }
      },
    } };
    return originalLoad.call(this, request, parent, ...args);
  };
  try { delete require.cache[path]; service = require(path); }
  finally { Module._load = originalLoad; }
  try {
    await assert.rejects(service.persistProposal({ proposalId: "cancelled-proposal", groups: [{ id: "g1" }] }, { signal: controller.signal }), /Generation deadline/);
    assert.equal(committed, false);
    assert.equal(rolledBack, true);
    await assert.rejects(service.persistProposal({ proposalId: "late-proposal", groups: [{ id: "g1" }] }, { signal: controller.signal }), /Generation deadline/);
  } finally { if (cached) require.cache[path] = cached; else delete require.cache[path]; }
});
