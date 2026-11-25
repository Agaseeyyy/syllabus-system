"use strict";
// §138 Phase 1 read-only inspection: owner proposal shape + candidate seeds.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const { prisma } = require("../../backend/src/shared/lib/db");
const ROOT = __dirname;
const clean = v => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

(async () => {
  const proposal = await prisma.syllabusAiUpdate.findUnique({ where: { id: "prop_e0ea4f108c7461c177e8e62c" } });
  const draft = await prisma.syllabus.findUnique({ where: { id: "cmwvyts630001gxse9gqwv27z" } });
  const seed = await prisma.syllabus.findUnique({ where: { id: "oracle_smoke_web3_20261125" } });
  const out = {
    at: new Date().toISOString(),
    proposal: proposal ? { id: proposal.id, status: proposal.status, createdAt: proposal.createdAt,
      groupCount: Array.isArray(proposal.groups) ? proposal.groups.length : null,
      groups: (proposal.groups ?? []).map(g => ({ target: g.targetSection, operation: g.operation,
        metadataKeys: Object.keys(g.metadata ?? {}), changeKind: Array.isArray(g.changes) ? "rows" : typeof g.changes })) } : null,
    draft: draft ? { id: draft.id, templateId: draft.templateId, updatedAt: draft.updatedAt,
      sections: Object.keys(draft.contents ?? {}),
      lp: (draft.contents?.learning_plan ?? []).map((r, i) => ({ i,
        week: clean(r.time_frame ?? r.week_range ?? r.week ?? r.timeFrame),
        topic: clean(r.content_area ?? r.learning_content ?? r.topics ?? r.contentArea).slice(0, 160),
        care: /care\s*week/i.test(String(r.content_area ?? "")),
        refsLen: String(r.references ?? "").length })) } : null,
    seed: seed ? { id: seed.id, templateId: seed.templateId, sections: Object.keys(seed.contents ?? {}),
      lp: (seed.contents?.learning_plan ?? []).map((r, i) => ({ i,
        week: clean(r.time_frame ?? r.week_range ?? r.week ?? r.timeFrame),
        topic: clean(r.content_area ?? r.learning_content ?? r.topics ?? r.contentArea).slice(0, 100),
        refsLen: String(r.references ?? "").length })) } : null,
  };
  fs.writeFileSync(`${ROOT}/inspect.json`, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify({ proposal: out.proposal, draftSections: out.draft?.sections,
    lpRows: out.draft?.lp?.length, seedSections: out.seed?.sections }, null, 2));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
