"use strict";
// §140 — delete harness-owned clones (proposals cascade), verify sources unchanged.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const SOURCES = ["cmwvyts630001gxse9gqwv27z", "cmwvz3p2n0002gxsea1ptvodo", "oracle_smoke_web3_20261125"];
const CLONES = ["latency140_fill_clone", "latency140_full_clone"];

(async () => {
  const before = {};
  for (const id of SOURCES) {
    const row = await prisma.syllabus.findUnique({ where: { id }, include: { instructors: true } });
    before[id] = row ? hash(row) : null;
  }
  const proposals = await prisma.syllabusAiUpdate.count({ where: { syllabusId: { in: CLONES } } });
  const removed = await prisma.syllabus.deleteMany({ where: { id: { in: CLONES } } });
  const after = {};
  for (const id of SOURCES) {
    const row = await prisma.syllabus.findUnique({ where: { id }, include: { instructors: true } });
    after[id] = row ? hash(row) : null;
  }
  const receipt = { at: new Date().toISOString(), clones: CLONES, deleted: removed.count,
    cascadeProposalsBefore: proposals, sourcesUnchanged: SOURCES.every(id => before[id] === after[id]),
    remainingClones: (await prisma.syllabus.findMany({ where: { id: { in: CLONES } }, select: { id: true } })).map(row => row.id) };
  fs.writeFileSync(`${__dirname}/cleanup-receipt.json`, JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
