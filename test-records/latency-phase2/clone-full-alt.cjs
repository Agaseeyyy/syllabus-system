"use strict";
// §140 L4 spare — reset the harness-owned full clone from the phase1-proven
// full/auto seed. Source hash verified unchanged; no proposal applied.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const ID = "latency140_full_clone";
const SOURCE = "oracle_smoke_web3_20261125";
const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");

(async () => {
  const seed = await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  if (!seed) throw new Error(`source missing: ${SOURCE}`);
  const before = hash(seed);
  await prisma.syllabus.deleteMany({ where: { id: ID } });
  await prisma.syllabus.create({ data: {
    id: ID, academicYear: `9999-LATENCY-140-L4-${Date.now()}`, semester: seed.semester, yearLevel: seed.yearLevel,
    status: "DRAFT", archived: false, checkedAt: seed.checkedAt, contents: structuredClone(seed.contents),
    selectedProgramOutcomes: seed.selectedProgramOutcomes, choiceSelections: seed.choiceSelections,
    standardsSnapshot: seed.standardsSnapshot, standardsRevision: seed.standardsRevision,
    standardsReadiness: seed.standardsReadiness, templateId: seed.templateId, courseId: seed.courseId,
    curriculumId: seed.curriculumId, creatorId: seed.creatorId, isPublic: false, publicShareToken: null,
    editLockUserId: null, editLockUserName: null, editLockExpiresAt: null,
    instructors: { connect: seed.instructors.map(i => ({ id: i.id })) },
  } });
  const after = await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  const receipt = { id: ID, source: SOURCE, sourceHashBefore: before, sourceHashAfter: hash(after), sourceUnchanged: before === hash(after) };
  fs.writeFileSync(`${__dirname}/clone-full-alt.json`, JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
