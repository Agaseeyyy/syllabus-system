"use strict";
// §138 Phase 1 — disposable clone creation. Harness-owned seed/snapshot only;
// no off-limits draft is read or written. Source hashes verified unchanged.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const ROOT = __dirname;

const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const CLONES = [
  { id: "latency138_fill_clone", source: "cmwvyts630001gxse9gqwv27z" },
  { id: "latency138_full_clone", source: "oracle_smoke_web3_20261125" },
];

(async () => {
  const receipt = { at: new Date().toISOString(), clones: [] };
  for (const { id, source } of CLONES) {
    const seed = await prisma.syllabus.findUnique({ where: { id: source }, include: { instructors: true } });
    if (!seed) throw new Error(`source missing: ${source}`);
    const before = hash(seed);
    await prisma.syllabus.deleteMany({ where: { id } });
    await prisma.syllabus.create({ data: {
      id, academicYear: `9999-LATENCY-138-${Date.now()}`, semester: seed.semester, yearLevel: seed.yearLevel,
      status: "DRAFT", archived: false, checkedAt: seed.checkedAt, contents: structuredClone(seed.contents),
      selectedProgramOutcomes: seed.selectedProgramOutcomes, choiceSelections: seed.choiceSelections,
      standardsSnapshot: seed.standardsSnapshot, standardsRevision: seed.standardsRevision,
      standardsReadiness: seed.standardsReadiness, templateId: seed.templateId, courseId: seed.courseId,
      curriculumId: seed.curriculumId, creatorId: seed.creatorId, isPublic: false, publicShareToken: null,
      editLockUserId: null, editLockUserName: null, editLockExpiresAt: null,
      instructors: { connect: seed.instructors.map(i => ({ id: i.id })) },
    } });
    const after = await prisma.syllabus.findUnique({ where: { id: source }, include: { instructors: true } });
    receipt.clones.push({ id, source, sourceHashBefore: before, sourceHashAfter: hash(after),
      sourceUnchanged: before === hash(after) });
  }
  fs.writeFileSync(`${ROOT}/clones.json`, JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt.clones.map(c => ({ id: c.id, source: c.source, unchanged: c.sourceUnchanged })), null, 2));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
