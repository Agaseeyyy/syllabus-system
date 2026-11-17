"use strict";
// THROWAWAY deeper analysis: identity of top results + precise rule emulation.
const fs = require("fs");
const path = require("path");
const r = JSON.parse(fs.readFileSync(path.join(__dirname, "results.json"), "utf8"));

function show(q, n = 12) {
  const item = r.queries.find((x) => x.query === q);
  console.log(`\n=== "${q}" [${item.cls}] max=${item.max} ===`);
  for (const row of item.topRows.slice(0, n)) {
    const ov = item.overlap.find((o) => o.id === row.id) || {};
    console.log(`  ${row.sim.toFixed(4)} fullSubstr=${ov.fullSubstr} anyTok=${ov.anyToken} | ${row.title.slice(0, 90)}`);
  }
  const kw = item.overlap.filter((o) => o.fullSubstr).length;
  const tok = item.overlap.filter((o) => o.anyToken).length;
  console.log(`  TOP30 keyword-fullSubstr=${kw} anyToken>=3=${tok}`);
}
[
  "cisco packet tracer", "networking fundamentals", "web systems and technologies",
  "data structures and algorithms", "database management systems", "object oriented programming",
  "mga pangunahing konsepto ng networking", "pagpapatupad ng web system",
  "zzqqxx99887766nonsense", "qqqzzz", "0xDEADBEEF", "asdfghjkl", "lorem ipsum dolor sit amet",
  "systems", "introduction", "management",
].forEach((q) => show(q));

// Emulate proposed rules over the captured top-30 and over top-8.
const RULES = {
  "A: static>=0.35": (s, o) => s >= 0.35,
  "A: static>=0.40": (s, o) => s >= 0.40,
  "A: static>=0.45": (s, o) => s >= 0.45,
  "B: kw-anyToken AND >=0.25": (s, o) => s >= 0.25 && o.anyToken,
  "B2: kw-fullSubstr OR >=0.45": (s, o) => o.fullSubstr || s >= 0.45,
  "C: rel>=0.55*max AND >=0.30": (s, o, max) => s >= 0.30 && s >= 0.55 * max,
  "C2: gap ratio>=0.60*max AND >=0.30": (s, o, max) => s >= 0.30 && s >= 0.60 * max,
  "A+C: >=0.35 AND >=0.60*max": (s, o, max) => s >= 0.35 && s >= 0.60 * max,
};
console.log("\n\n=== RULE EMULATION (count surviving in top-8 / top-30) ===");
for (const item of r.queries) {
  const max = item.max;
  const parts = Object.entries(RULES).map(([name, fn]) => {
    const t8 = item.overlap.slice(0, 8).filter((o) => fn(o.sim, o, max)).length;
    const t30 = item.overlap.filter((o) => fn(o.sim, o, max)).length;
    return `${name}=${t8}/${t30}`;
  });
  console.log(`[${item.cls}] "${item.query}" max=${max}: ${parts.join("  ")}`);
}
