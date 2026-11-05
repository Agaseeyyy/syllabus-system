"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { completionSummary } = require("../scripts/live-syllabus-generation-audit");

test("audit captures errors embedded in successful HTTP event streams", () => {
  const result = completionSummary('data: {"model":"test","choices":[]}\n\ndata: {"error":{"message":"status_code=429, upstream unavailable"}}\n\ndata: [DONE]\n');
  assert.deepEqual(result.errors, ["status_code=429, upstream unavailable"]);
  assert.equal(result.returnedModel, "test");
  assert.deepEqual(completionSummary('data: {"choices":[]}\n\ndata: [DONE]\n').errors, []);
});
