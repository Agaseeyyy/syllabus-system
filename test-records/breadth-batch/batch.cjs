#!/usr/bin/env node
// batch.cjs — sequential driver for specs 02..26 with 75s gaps + auth refresh.
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const SPECS = "/tmp/opencode/breadth/specs";
const LOG = "/tmp/opencode/breadth/batch.log";
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const log = (m) => { const line = `[${new Date().toISOString()}] ${m}`; fs.appendFileSync(LOG, line + "\n"); console.log(line); };

(async () => {
  const files = fs.readdirSync(SPECS).filter(f => f.endsWith(".json")).sort();
  const startAt = Number(process.argv[2] || 2);
  let lastRefresh = 0;
  for (const f of files) {
    const n = Number(f.slice(0, 2));
    if (n < startAt) continue;
    const specPath = path.join(SPECS, f);
    // proactive refresh if cookies older than 12 min
    if (Date.now() - lastRefresh > 12 * 60 * 1000) {
      log("proactive cookie refresh");
      spawnSync("node", ["/tmp/opencode/breadth/refresh-login3.cjs"], { encoding: "utf8" });
      lastRefresh = Date.now();
    }
    log(`START ${f}`);
    let attempt = 0, ok = false;
    while (attempt < 3 && !ok) {
      attempt++;
      const r = spawnSync("node", ["/tmp/opencode/breadth/runner.cjs", specPath], { encoding: "utf8", timeout: 10 * 60 * 1000 });
      const out = (r.stdout || "") + (r.stderr || "");
      log(`  exit=${r.status} ${out.trim().split("\n").slice(-3).join(" || ")}`);
      if (r.status === 0) { ok = true; break; }
      if (r.status === 4 || r.status === 2) { // auth expired (poll or draft read)
        log("  refreshing cookies...");
        spawnSync("node", ["/tmp/opencode/breadth/refresh-login3.cjs"], { encoding: "utf8" });
        continue;
      }
      if (r.status === 5) { log("  HANG recorded, moving on"); ok = true; break; }
      await sleep(120000);
    }
    if (n < 26) { log(`  gap 75s`); await sleep(75000); }
  }
  log("BATCH COMPLETE");
})();
