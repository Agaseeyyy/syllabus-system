"use strict";
// §140 Phase 2 — disposable clone creation/reset. Harness-owned clones only;
// source drafts are read by metadata/contents to build the clone and hashed
// before/after to prove they were not written. No proposal is applied.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const ROOT = __dirname;

const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const SOURCES = {
  fill: "cmwvyts630001gxse9gqwv27z",
  full: "cmwvz3p2n0002gxsea1ptvodo",
};
const CLONES = [
  { id: "latency140_fill_clone", source: SOURCES.fill },
  { id: "latency140_full_clone", source: SOURCES.full },
];
const action = process.argv[2] ?? "create";

(async () => {
  const receipt = { at: new Date().toISOString(), action, clones: [] };
  for (const { id, source } of CLONES) {
    const seed = await prisma.syllabus.findUnique({ where: { id: source }, include: { instructors: true } });
    if (!seed) throw new Error(`source missing: ${source}`);
    const before = hash(seed);
    if (action === "reset") {
      await prisma.syllabus.update({ where: { id }, data: {
        contents: structuredClone(seed.contents), academicYear: `9999-LATENCY-140-${Date.now()}`,
      } });
    } else {
      await prisma.syllabus.deleteMany({ where: { id } });
      await prisma.syllabus.create({ data: {
        id, academicYear: `9999-LATENCY-140-${Date.now()}`, semester: seed.semester, yearLevel: seed.yearLevel,
        status: "DRAFT", archived: false, checkedAt: seed.checkedAt, contents: structuredClone(seed.contents),
        selectedProgramOutcomes: seed.selectedProgramOutcomes, choiceSelections: seed.choiceSelections,
        standardsSnapshot: seed.standardsSnapshot, standardsRevision: seed.standardsRevision,
        standardsReadiness: seed.standardsReadiness, templateId: seed.templateId, courseId: seed.courseId,
        curriculumId: seed.curriculumId, creatorId: seed.creatorId, isPublic: false, publicShareToken: null,
        editLockUserId: null, editLockUserName: null, editLockExpiresAt: null,
        instructors: { connect: seed.instructors.map(i => ({ id: i.id })) },
      } });
    }
    const after = await prisma.syllabus.findUnique({ where: { id: source }, include: { instructors: true } });
    receipt.clones.push({ id, source, sourceHashBefore: before, sourceHashAfter: hash(after),
      sourceUnchanged: before === hash(after) });
  }
  fs.writeFileSync(`${ROOT}/clones.json`, JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt.clones.map(c => ({ id: c.id, source: c.source, unchanged: c.sourceUnchanged })), null, 2));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
