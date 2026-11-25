"use strict";
// §140 — offline comparison of the two fill A/B receipts. No DB, no provider.
const fs = require("node:fs");
const path = require("node:path");
const ROOT = __dirname;
const clean = value => String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

function read(label) {
  const job = JSON.parse(fs.readFileSync(path.join(ROOT, `${label}-job.json`), "utf8"));
  const summary = JSON.parse(fs.readFileSync(path.join(ROOT, `${label}-summary.json`), "utf8"));
  const proposal = JSON.parse(fs.readFileSync(path.join(ROOT, `${label}-proposal.json`), "utf8"));
  const phaseList = job.phases ?? [];
  const sections = phaseList.filter(phase => phase.name.startsWith("section."));
  const basePhases = phaseList.filter(phase => !phase.name.startsWith("section."));
  return { label, jobId: summary.jobId, proposalId: summary.proposalId,
    wallMs: basePhases.reduce((sum, phase) => sum + phase.ms, 0),
    phases: Object.fromEntries(basePhases.map(phase => [phase.name, phase.ms])),
    sectionTimings: sections.map(phase => ({ name: phase.name, ms: phase.ms })),
    groups: (proposal?.groups ?? []).map(group => {
      const changes = Array.isArray(group.changes) ? group.changes : null;
      const text = changes ? "" : String(group.changes ?? "");
      const rows = changes ?? [];
      const cells = rows.flatMap(row => Object.values(row ?? {}).filter(value => typeof value === "string"));
      return { target: group.targetSection, operation: group.operation ?? null,
        rowCount: rows.length, textChars: text.length, textWords: clean(text).split(" ").filter(Boolean).length,
        nonEmptyCells: cells.filter(value => clean(value).length > 0).length,
        totalCells: cells.length,
        citationLines: (text + cells.join(" ")).split(/\n/).filter(line => /https?:\/\/|RefId|SOURCE:/i.test(line)).length,
        metadataKeys: Object.keys(group.metadata ?? {}).sort() };
    }),
    weeks: summary.perWeekMapping.map(week => ({ rowIndex: week.rowIndex, status: week.status,
      sources: week.sources.length, reasons: week.reasons })),
  };
}

const a = read(process.argv[2] ?? "L2a");
const b = read(process.argv[3] ?? "L2b");
const result = {
  wall: { [a.label]: a.wallMs, [b.label]: b.wallMs, deltaMs: b.wallMs - a.wallMs },
  phases: { [a.label]: a.phases, [b.label]: b.phases },
  sectionTimings: { [a.label]: a.sectionTimings, [b.label]: b.sectionTimings },
  groups: { [a.label]: a.groups, [b.label]: b.groups },
  weeks: { [a.label]: a.weeks, [b.label]: b.weeks },
  weekStatusParity: JSON.stringify(a.weeks.map(w => [w.rowIndex, w.status, w.sources > 0])) ===
    JSON.stringify(b.weeks.map(w => [w.rowIndex, w.status, w.sources > 0])),
};
fs.writeFileSync(path.join(ROOT, `${a.label}-vs-${b.label}.json`), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ wall: result.wall, weekStatusParity: result.weekStatusParity,
  groupTargets: { [a.label]: a.groups.map(g => g.target), [b.label]: b.groups.map(g => g.target) },
  groups: result.groups }, null, 2));
