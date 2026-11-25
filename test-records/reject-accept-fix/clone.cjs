"use strict";
// Fresh disposable clone of any source draft. Source row is READ-ONLY and
// SHA-256 hashed before/after the clone insert. No applies, no source writes.
// Usage: node clone.cjs <LABEL> <SOURCE_ID> <NEW_CLONE_ID>
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");

const ROOT = __dirname;
const [label, SOURCE, CLONE] = process.argv.slice(2);
if (!label || !SOURCE || !CLONE) throw new Error("usage: node clone.cjs LABEL SOURCE NEW_CLONE");

(async () => {
  const src = await prisma.Syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  if (!src) throw new Error(`source ${SOURCE} not found`);
  const beforeHash = crypto.createHash("sha256").update(JSON.stringify(src)).digest("hex");
  await prisma.Syllabus.deleteMany({ where: { id: CLONE } });
  const clone = await prisma.Syllabus.create({ data: {
    id: CLONE,
    academicYear: `9999-LSC-${Date.now()}`, semester: src.semester, yearLevel: src.yearLevel,
    status: "DRAFT", archived: false, checkedAt: src.checkedAt,
    contents: structuredClone(src.contents), selectedProgramOutcomes: src.selectedProgramOutcomes,
    choiceSelections: src.choiceSelections, standardsSnapshot: src.standardsSnapshot,
    standardsRevision: src.standardsRevision, standardsReadiness: src.standardsReadiness,
    templateId: src.templateId, courseId: src.courseId, curriculumId: src.curriculumId,
    creatorId: src.creatorId, isPublic: false, publicShareToken: null,
    editLockUserId: null, editLockUserName: null, editLockExpiresAt: null,
    instructors: { connect: src.instructors.map(i => ({ id: i.id })) },
  } });
  const after = await prisma.Syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  const afterHash = crypto.createHash("sha256").update(JSON.stringify(after)).digest("hex");
  const result = { label, cloneId: clone.id, source: SOURCE, sourceHashBefore: beforeHash, sourceHashAfter: afterHash,
    sourceUnchanged: beforeHash === afterHash, lpRows: clone.contents?.learning_plan?.length ?? 0,
    courseCode: (await prisma.Courses.findUnique({ where: { id: src.courseId } }))?.courseCode,
    clonedAt: new Date().toISOString() };
  fs.writeFileSync(path.join(ROOT, `${label}-clone.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
})().catch(e => { console.error("ERR", e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
