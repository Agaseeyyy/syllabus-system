"use strict";
// Edit-normalization live verification: fresh disposable DRAFT clones.
// Source draft and all user drafts untouched; zero model calls here.
require("dotenv").config({ path: require("path").join(__dirname, "../../backend/.env") });
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { prisma } = require("../../backend/src/shared/lib/db");

const OUT = __dirname;
const SOURCE_ID = "cmwti0hwh00056ksecso1i2bz";
const TAGS = ["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8"];
const hash = (v) => crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex");
// A real accepted baseline: all clones start from DLO cells that already carry
// the canonical <ol>, so byte-identical / grow / shrink checks are meaningful.
const BASE_CONTENTS = JSON.parse(fs.readFileSync(path.join(OUT, "..", "gad-ai-live", "F2-BASE-after-contents.json"), "utf8"));

(async () => {
  const src = await prisma.Syllabus.findUnique({ where: { id: SOURCE_ID }, include: { instructors: true } });
  const course = await prisma.Courses.findUnique({ where: { id: src.courseId } });
  const result = {};
  for (const tag of TAGS) {
    const ay = `EDITNORM-${tag}`;
    await prisma.Syllabus.deleteMany({ where: { courseId: src.courseId, curriculumId: src.curriculumId, academicYear: ay } });
    const clone = await prisma.Syllabus.create({
      data: {
        academicYear: ay, semester: src.semester, yearLevel: src.yearLevel, status: "DRAFT", archived: false,
        checkedAt: src.checkedAt, contents: JSON.parse(JSON.stringify(BASE_CONTENTS)),
        selectedProgramOutcomes: src.selectedProgramOutcomes, choiceSelections: src.choiceSelections,
        standardsSnapshot: src.standardsSnapshot, templateId: src.templateId, courseId: src.courseId,
        curriculumId: src.curriculumId, creatorId: src.creatorId, isPublic: false, publicShareToken: null,
        editLockUserId: null, editLockUserName: null, editLockExpiresAt: null,
        instructors: { connect: src.instructors.map((i) => ({ id: i.id })) },
      },
    });
    await prisma.syllabusAiUpdate.deleteMany({ where: { syllabusId: clone.id } });
    result[tag] = { cloneId: clone.id, academicYear: ay, courseCode: course?.courseCode,
      contentsHash: hash(clone.contents), lpRows: Array.isArray(clone.contents?.learning_plan) ? clone.contents.learning_plan.length : 0 };
  }
  fs.writeFileSync(path.join(OUT, "clones.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
})().catch((e) => { console.error("ERR", e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
