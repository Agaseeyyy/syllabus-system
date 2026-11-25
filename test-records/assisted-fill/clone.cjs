"use strict";
// §144 live harness — disposable clones only. The source seed is hashed before
// and after; no off-limits draft is opened, written or applied.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend/.env" });
const fs = require("node:fs");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const ROOT = __dirname;

const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const SOURCE = "cmwvyts630001gxse9gqwv27z";
const CLONES = ["assisted144_fill_L1", "assisted144_fill_L2", "assisted144_fill_L3", "assisted144_fill_L4"];

(async () => {
  const receipt = { at: new Date().toISOString(), source: SOURCE, clones: [] };
  const seed = await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  if (!seed) throw new Error(`source missing: ${SOURCE}`);
  const before = hash(seed);
  for (const id of CLONES) {
    await prisma.syllabus.deleteMany({ where: { id } });
    await prisma.syllabus.create({ data: {
      id, academicYear: `9999-ASSISTED-144-${Date.now()}`, semester: seed.semester, yearLevel: seed.yearLevel,
      status: "DRAFT", archived: false, checkedAt: seed.checkedAt, contents: structuredClone(seed.contents),
      selectedProgramOutcomes: seed.selectedProgramOutcomes, choiceSelections: seed.choiceSelections,
      standardsSnapshot: seed.standardsSnapshot, standardsRevision: seed.standardsRevision,
      standardsReadiness: seed.standardsReadiness, templateId: seed.templateId, courseId: seed.courseId,
      curriculumId: seed.curriculumId, creatorId: seed.creatorId, isPublic: false, publicShareToken: null,
      editLockUserId: null, editLockUserName: null, editLockExpiresAt: null,
      instructors: { connect: seed.instructors.map(i => ({ id: i.id })) },
    } });
  }
  const after = await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  receipt.clonesCreated = CLONES;
  receipt.sourceHashBefore = before;
  receipt.sourceHashAfter = hash(after);
  receipt.sourceUnchanged = before === hash(after);
  fs.writeFileSync(`${ROOT}/clones.json`, JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt, null, 2));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
