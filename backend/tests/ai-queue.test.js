const test = require("node:test");
const assert = require("node:assert/strict");
const { ConcurrencyLimiter } = require("../src/modules/ai/queue");

test("queued calls transfer slots without leaking active capacity", async () => {
  const queue = new ConcurrencyLimiter(2);
  let active = 0, peak = 0;
  await Promise.all(Array.from({ length: 20 }, () => queue.run(async () => {
    active++; peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, 1));
    active--;
  })));
  assert.equal(peak, 2);
  assert.equal(queue.active, 0);
  assert.equal(queue.waiters.length, 0);
  assert.equal(await queue.run(async () => "subsequent request"), "subsequent request");
});

test("aborted queued calls are removed and do not consume the next slot", async () => {
  const queue = new ConcurrencyLimiter(1);
  let release;
  const first = queue.run(() => new Promise(resolve => { release = resolve; }));
  const controller = new AbortController();
  const blocked = queue.run(() => assert.fail("aborted task ran"), controller.signal);
  controller.abort(new Error("test deadline"));
  await assert.rejects(blocked, /test deadline/);
  release(); await first;
  assert.equal(queue.active, 0);
  assert.equal(await queue.run(async () => 42), 42);
});
