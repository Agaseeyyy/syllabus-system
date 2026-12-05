"use strict";

// Per-job token accumulator. AsyncLocalStorage keeps provider calls from every
// nested generation phase pointed at the single usage row opened by the
// controller, without threading a collector through every function signature.

const { AsyncLocalStorage } = require("node:async_hooks");

const storage = new AsyncLocalStorage();

/** Run `fn` with `store` as the active token accumulator. */
function runWithUsage(store, fn) {
  return storage.run(store, fn);
}

function numberOrZero(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Add one provider call's usage to the active job accumulator.
 * No-ops outside a job context (and for malformed usage objects) so every
 * existing LLM call path stays unchanged when no generation job is running.
 */
function recordUsage(usage) {
  const store = storage.getStore();
  if (!store || !usage || typeof usage !== "object") return;

  const input = numberOrZero(usage.inputTokens ?? usage.promptTokens ?? usage.prompt_tokens);
  const output = numberOrZero(usage.outputTokens ?? usage.completionTokens ?? usage.output_tokens);
  const total = numberOrZero(usage.totalTokens ?? usage.total_tokens ?? input + output);

  store.modelCalls = (Number(store.modelCalls) || 0) + 1;
  store.inputTokens = (Number(store.inputTokens) || 0) + input;
  store.outputTokens = (Number(store.outputTokens) || 0) + output;
  store.totalTokens = (Number(store.totalTokens) || 0) + total;
}

module.exports = { runWithUsage, recordUsage };
