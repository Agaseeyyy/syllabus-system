"use strict";

// Shared worker pool: N concurrent workers pulling from one queue.
// Workers own counting, logging, and error handling; the pool only schedules.
// NOTE: items[idx++] runs synchronously before the first await in each
// worker, so queue claims are race-free under concurrent workers.
async function runBatched(items, worker, { concurrency = 3 } = {}) {
  let idx = 0;

  async function processNext() {
    while (idx < items.length) {
      const item = items[idx++];
      await worker(item);
    }
  }

  const count = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: count }, () => processNext()));
}

module.exports = { runBatched };
