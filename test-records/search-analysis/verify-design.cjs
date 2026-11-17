"use strict";
// THROWAWAY: verify recommended design = top-score gate (absolute) +
// modest per-result floor, applied at the service (Books-tab) layer.
const fs = require("fs");
const path = require("path");
const r = JSON.parse(fs.readFileSync(path.join(__dirname, "results.json"), "utf8"));
const GATE = 0.47, FLOOR = 0.35, LIMIT = 8;
console.log(`Design: reject query if top1 < ${GATE}; keep results with sim >= ${FLOOR}; limit ${LIMIT}`);
console.log("query | class | top1 | gate-pass | kept(top30) | returned");
for (const item of r.queries) {
  const top1 = item.max;
  const pass = top1 >= GATE;
  const kept = pass ? item.overlap.filter(o => o.sim >= FLOOR) : [];
  console.log(`"${item.query}" | ${item.cls} | ${top1} | ${pass} | ${kept.length} | ${Math.min(kept.length, LIMIT)}`);
}
// margins
const garbageMax = Math.max(...r.queries.filter(x=>x.cls.startsWith("garbage")).map(x=>x.max));
const realMin = Math.min(...r.queries.filter(x=>x.cls==="real"||x.cls==="filipino").map(x=>x.max));
console.log(`\nGarbage ceiling=${garbageMax}; Real floor=${realMin}; gap=${(realMin-garbageMax).toFixed(4)}; gate ${GATE} leaves margins: garbage ${(GATE-garbageMax).toFixed(4)}, real ${(realMin-GATE).toFixed(4)}`);
