class ConcurrencyLimiter {
  constructor(max = 2) {
    this.max = max;
    this.active = 0;
    this.waiters = [];
  }

  async run(fn, signal) {
    signal?.throwIfAborted();
    if (this.active >= this.max) {
      await new Promise((resolve, reject) => {
        const waiter = { resolve, signal, abort: null };
        waiter.abort = () => {
          const index = this.waiters.indexOf(waiter);
          if (index >= 0) this.waiters.splice(index, 1);
          reject(signal.reason);
        };
        this.waiters.push(waiter);
        signal?.addEventListener("abort", waiter.abort, { once: true });
      });
    } else this.active++;
    try {
      signal?.throwIfAborted();
      return await fn();
    } finally {
      if (this.waiters.length > 0) {
        const waiter = this.waiters.shift();
        waiter.signal?.removeEventListener("abort", waiter.abort);
        waiter.resolve();
      } else {
        this.active--;
      }
    }
  }
}

const limiter = new ConcurrencyLimiter(Number(process.env.AI_CONCURRENCY) || 2);

async function enqueue({ fn, signal }) {
  return limiter.run(fn, signal);
}

module.exports = { enqueue, ConcurrencyLimiter };
