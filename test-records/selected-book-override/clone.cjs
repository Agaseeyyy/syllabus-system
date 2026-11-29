"use strict";
// §151 — disposable clone of the user's empty draft for the live override test.
// The source row is READ-ONLY: only a new syllabus row is written; no proposal
// is applied and no user-draft field is touched.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const SOURCE = "cmwyup06w0002x9senft5wi4n";
const CLONE = "cmwyysu010000x9se151ovr1";
const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");

(async () => {
  const source = await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  if (!source) throw new Error("source draft missing");
  const before = hash(source);
  await prisma.syllabus.deleteMany({ where: { id: CLONE } });
  await prisma.syllabus.create({ data: {
    id: CLONE, academicYear: "EXCL151-R1", semester: source.semester,
    yearLevel: source.yearLevel, status: "DRAFT", archived: false, checkedAt: source.checkedAt,
    contents: structuredClone(source.contents), selectedProgramOutcomes: source.selectedProgramOutcomes,
    choiceSelections: source.choiceSelections, standardsSnapshot: source.standardsSnapshot,
    standardsRevision: source.standardsRevision, standardsReadiness: source.standardsReadiness,
    templateId: source.templateId, courseId: source.courseId, curriculumId: source.curriculumId,
    creatorId: source.creatorId, isPublic: false, publicShareToken: null,
    editLockUserId: null, editLockUserName: null, editLockExpiresAt: null,
    instructors: { connect: source.instructors.map(item => ({ id: item.id })) },
  } });
  const after = hash(await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } }));
  const receipt = { source: SOURCE, clone: CLONE, sourceHashBefore: before, sourceHashAfter: after,
    sourceUnchanged: before === after, sourceUpdatedAt: source.updatedAt,
    cloneContentsHash: hash((await prisma.syllabus.findUnique({ where: { id: CLONE } })).contents),
    createdAt: new Date().toISOString() };
  fs.writeFileSync(path.join(__dirname, "clone-receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt));
})().catch(error => { console.error(error.stack); process.exit(1); }).finally(() => prisma.$disconnect());
