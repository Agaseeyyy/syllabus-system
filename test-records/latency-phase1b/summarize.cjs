"use strict";
// Compact machine-readable receipts from the three live clone runs.
const fs = require("node:fs");
const ROOT = __dirname;
const BASELINE = { source: "§142 owner run", jobId: "49da64ef279b6215aa58aa58", proposalId: "prop_180a199e9e1f18feac813e15",
  wallMs: 191106, phases: { plan: 12449, sections: 74150, citations: 102035, review: 239, assemble: 1958 },
  weekGapMs: 48338, oracleMs: 24148, oracleFetches: 6, oracleLines: 0,
  judgeCalls: "15/32", judgeCumulativeMs: 36713, judgePeakInFlight: 1, invalidJsonRetries: 1, coverage: "9/10" };
const out = { baseline: BASELINE, runs: {} };
for (const label of ["L1", "L2", "L3"]) {
  const s = JSON.parse(fs.readFileSync(`${ROOT}/${label}-summary.json`, "utf8"));
  const events = s.citationEvents;
  const find = re => events.find(e => re.test(e.message))?.message ?? "";
  const weekLevel = find(/^Week-level judge batches/).match(/waves of up to (\d+) in (\d+)ms; assessor peak (\d+) in flight, (\d+\/\d+) calls/);
  const judgeOverall = find(/^Component-level citation planning/).match(/Assessment calls: (\d+\/\d+); elapsed (\d+s)/);
  const log = fs.readFileSync(`${ROOT}/${label}-backend.log`, "utf8");
  out.runs[label] = {
    jobId: s.jobId, proposalId: s.proposalId, base: s.base, wallMs: s.wallMs,
    phases: Object.fromEntries(s.phases.map(p => [p.name, p.ms])),
    weekGapMs: Number(find(/Week-gap targeted discovery/).match(/in (\d+)ms/)?.[1] ?? 0),
    weekLevel: weekLevel ? { wavesOf: Number(weekLevel[1]), elapsedMs: Number(weekLevel[2]), peakInFlight: Number(weekLevel[3]), calls: weekLevel[4] } : null,
    judgeOverall: judgeOverall ? { calls: judgeOverall[1], elapsed: judgeOverall[2] } : null,
    oracleEvents: events.filter(e => /oracle/i.test(e.message)).length,
    invalidJsonRetries: (log.match(/chunk attempt \d+ failed/g) ?? []).length,
    coverage: `${s.perWeekMapping.filter(m => m.sources.length).length}/${s.perWeekMapping.length}`,
    gapReasons: [...new Set(s.perWeekMapping.flatMap(m => m.gaps))],
  };
}
fs.writeFileSync(`${ROOT}/summary.json`, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
