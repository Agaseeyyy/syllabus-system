"use strict";
// §141 — disposable clone from the 9-group full/auto seed. Off-limits source is
// READ ONLY (hashed before/after); no proposal is ever applied to it.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const ROOT = __dirname;
const SOURCE = "cmwvz3p2n0002gxsea1ptvodo"; // off-limits user draft — clone source only
const CLONE = process.argv[2] ?? "bookguard141_full_clone";
const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");

(async () => {
  const seed = await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  if (!seed) throw new Error(`source missing: ${SOURCE}`);
  const before = hash(seed);
  await prisma.syllabus.deleteMany({ where: { id: CLONE } });
  await prisma.syllabus.create({ data: {
    id: CLONE, academicYear: `9999-BOOKGUARD-141-${Date.now()}`, semester: seed.semester, yearLevel: seed.yearLevel,
    status: "DRAFT", archived: false, checkedAt: seed.checkedAt, contents: structuredClone(seed.contents),
    selectedProgramOutcomes: seed.selectedProgramOutcomes, choiceSelections: seed.choiceSelections,
    standardsSnapshot: seed.standardsSnapshot, standardsRevision: seed.standardsRevision,
    standardsReadiness: seed.standardsReadiness, templateId: seed.templateId, courseId: seed.courseId,
    curriculumId: seed.curriculumId, creatorId: seed.creatorId, isPublic: false, publicShareToken: null,
    editLockUserId: null, editLockUserName: null, editLockExpiresAt: null,
    instructors: { connect: seed.instructors.map(i => ({ id: i.id })) },
  } });
  const after = await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  const receipt = { at: new Date().toISOString(), clone: CLONE, source: SOURCE, sourceHashBefore: before,
    sourceHashAfter: hash(after), sourceUnchanged: before === hash(after) };
  fs.writeFileSync(`${ROOT}/clone-receipt.json`, JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
