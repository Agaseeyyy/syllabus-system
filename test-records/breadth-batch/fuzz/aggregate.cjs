// Aggregate fuzz/adversarial artifacts into one scorecard. TEST-ONLY.
const fs = require("fs");
const path = require("path");
const OUT = "/tmp/opencode/fuzz/runs-fuzz";
const read = (dir, n, fb) => { const p = path.join(dir, n); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : fb; };
const rows = [];
for (const name of fs.readdirSync(OUT).sort()) {
  const dir = path.join(OUT, name);
  if (!fs.statSync(dir).isDirectory() || !fs.existsSync(path.join(dir, "spec.json")) || !fs.existsSync(path.join(dir, "terminal.json"))) continue;
  const spec = read(dir, "spec.json", {});
  const terminal = read(dir, "terminal.json", {});
  const inv = read(dir, "invariants.json", {});
  const timings = read(dir, "timings.json", {});
  const proposal = read(dir, "proposal.json", {});
  const events = read(dir, "events.json", []);
  rows.push({
    dir: name, idx: spec.idx, tag: spec.tag, syllabus: spec.syllabusCode,
    instruction: spec.instruction, books: (spec.selectedBookIds || []).length,
    bookSource: spec.bookSource || "adversarial", exclusive: spec.exclusiveBooks, mode: spec.mode,
    language: spec.language, scope: spec.scope,
    status: terminal.status ?? terminal.stage, reasonCode: terminal.reasonCode ?? null,
    requiresClarification: Boolean(terminal.requiresClarification),
    clarificationPrompt: terminal.clarificationPrompt ?? null,
    error: terminal.error ?? null,
    proposalId: proposal.proposalId ?? null,
    seconds: timings.submitToTerminalSec ?? null,
    events: events.length,
    checks: Object.fromEntries(Object.entries(inv.checks || {}).map(([k,v])=>[k,v.ok])),
    defects: inv.defects ?? [],
  });
}
const tally = (k) => rows.reduce((a,r)=>{ const key=String(r[k]); a[key]=(a[key]||0)+1; return a; },{});
const score = {};
for (const i of ["I1","I2","I3","I4","I5","I6"]) score[i] = {
  pass: rows.filter(r=>r.checks[i]===true).length,
  fail: rows.filter(r=>r.checks[i]===false).length,
  missing: rows.filter(r=>r.checks[i]===undefined).length,
};
const out = {
  generatedAt: new Date().toISOString(), totalRuns: rows.length,
  outcomes: tally("status"), scorecard: score,
  bySyllabus: tally("syllabus"), byMode: tally("mode"), byLanguage: tally("language"),
  byBooks: tally("books"), byExclusive: tally("exclusive"),
  clarifications: rows.filter(r=>r.requiresClarification).map(r=>({tag:r.tag,prompt:r.clarificationPrompt})),
  allDefects: rows.filter(r=>r.defects.length).map(r=>({tag:r.tag,defects:r.defects})),
  rows,
};
fs.writeFileSync(path.join(OUT, "aggregate.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ totalRuns: out.totalRuns, outcomes: out.outcomes, scorecard: score, allDefects: out.allDefects.map(d=>`${d.tag}: ${d.defects.map(x=>x.invariant).join(",")}`) }, null, 2));
