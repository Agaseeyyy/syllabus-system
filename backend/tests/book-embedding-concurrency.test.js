"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("concurrent identical embeddings share work, but failures and completed values are not cached", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/embedding.model");
  const originalLoad = Module._load;
  let calls = 0;
  let fail = false;
  let release;
  let ready;
  const started = () => new Promise(resolve => { ready = resolve; });
  const pipeline = async () => async () => {
    calls++;
    ready?.();
    await new Promise(resolve => { release = resolve; });
    if (fail) throw new Error("embedding failed");
    return { dims: [1, 2], data: new Float32Array([1, 2]) };
  };
  Module._load = function(request, parent, ...args) { return parent?.filename === path && request === "@huggingface/transformers" ? { pipeline } : originalLoad.call(this, request, parent, ...args); };
  let embedOne;
  try { delete require.cache[path]; ({ embedOne } = require(path)); }
  finally { Module._load = originalLoad; delete require.cache[path]; }
  let start = started();
  const first = embedOne("same"), second = embedOne("same");
  await start;
  assert.equal(calls, 1);
  release();
  assert.deepEqual(await Promise.all([first, second]), [[1, 2], [1, 2]]);
  start = started();
  const third = embedOne("same");
  await start;
  assert.equal(calls, 2);
  release();
  await third;
  // Batch inference retries singly on failure, so release both attempts.
  fail = true;
  start = started();
  const failed = embedOne("failure");
  await start;
  start = started();
  release();
  await start;
  release();
  await assert.rejects(failed, /embedding failed/);
  fail = false;
  start = started();
  const retried = embedOne("failure");
  await start;
  release();
  assert.deepEqual(await retried, [1, 2]);
});
