class ConcurrencyLimiter {
  constructor(max = 2) {
    this.max = max;
    this.active = 0;
    this.waiters = [];
  }

  async run(fn) {
    if (this.active >= this.max) {
      await new Promise((resolve) => this.waiters.push(resolve));
    }
    this.active++;
    try {
      return await fn();
    } finally {
      if (this.waiters.length > 0) {
        this.waiters.shift()();
      } else {
        this.active--;
      }
    }
  }
}

const limiter = new ConcurrencyLimiter(Number(process.env.AI_CONCURRENCY) || 2);

async function enqueue({ fn }) {
  return limiter.run(fn);
}

module.exports = { enqueue };
