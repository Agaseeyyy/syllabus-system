"use strict";
// Read-only probe: never writes to any source draft. Prints sanitized LP rows.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const { prisma } = require("../../backend/src/shared/lib/db");
const clean = v => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
(async () => {
  for (const id of ["cmwvz3p2n0002gxsea1ptvodo", "oracle_smoke_web3_20261125"]) {
    const draft = await prisma.syllabus.findUnique({ where: { id }, include: { instructors: true } });
    if (!draft) { console.log(id, "MISSING"); continue; }
    const lp = draft.contents?.learning_plan ?? [];
    console.log(JSON.stringify({ id, title: String(draft.contents?.title ?? "").slice(0, 80),
      creatorId: draft.creatorId, instructors: draft.instructors.map(i => i.id), rows: lp.length,
      weeks: lp.map((r, i) => ({ i, week: clean(r.time_frame), topic: clean(r.content_area).slice(0, 110), refs: String(r.references ?? "").length,
        care: /care/i.test(clean(r.time_frame) + clean(r.content_area)) })) }, null, 2));
  }
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
