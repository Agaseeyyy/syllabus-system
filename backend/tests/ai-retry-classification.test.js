const test = require("node:test");
const assert = require("node:assert/strict");
const { isTransientProviderError, isProviderBusyError, ProviderBusyError, withRetry } = require("../src/modules/ai/llm/retry");

test("citation IDs and URLs containing status-like digits do not trigger retries", () => {
  const error = new Error('Rejected source W6afb8398869dbde261dde29915cdcf86507b587bd5528: https://example.com/507/internal/quota');
  error.reasonCode = "INVALID_GENERATION";
  error.status = 422;
  assert.equal(isTransientProviderError(error), false);
  assert.equal(isProviderBusyError(error), false);
  assert.equal(isTransientProviderError(new Error("Rejected source W507abc552def583")), false);
});

test("structured provider HTTP status takes precedence over message text", () => {
  assert.equal(isTransientProviderError({ statusCode: 503, message: "Service error" }), true);
  assert.equal(isTransientProviderError({ status: 408, message: "Service error" }), true);
  assert.equal(isProviderBusyError({ statusCode: 429, message: "Service error" }), true);
  for (const status of [400, 401, 402, 403, 404, 422]) {
    const error = { status, message: "unavailable internal server error quota 503" };
    assert.equal(isTransientProviderError(error), false);
    assert.equal(isProviderBusyError(error), false);
  }
});

test("provider busy and transport failures remain retryable", () => {
  assert.equal(isTransientProviderError(new ProviderBusyError("Provider is busy")), true);
  assert.equal(isTransientProviderError({ cause: { code: "ECONNRESET" }, message: "fetch failed" }), true);
  assert.equal(isTransientProviderError(new Error("HTTP 503: Service Unavailable")), true);
  assert.equal(isTransientProviderError({ status: "AI_INVALID_JSON", message: "Invalid JSON containing 503" }), false);
  assert.equal(isProviderBusyError({ status: "AI_INVALID_JSON", message: "Invalid JSON containing quota" }), false);
});

test("validation failures leave the retry loop after one call", async () => {
  let calls = 0;
  const error = Object.assign(new Error("Rejected source W507abc552 with quota in its URL"), { reasonCode: "INVALID_GENERATION", status: 422 });
  await assert.rejects(withRetry(async () => { calls++; throw error; }, 3), error);
  assert.equal(calls, 1);
});
