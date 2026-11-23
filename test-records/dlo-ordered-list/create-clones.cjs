"use strict";
// §98 live verification: create fresh disposable DRAFT clones.
// No source draft is modified, no proposal is applied, no settings/ai_config change.
// Run with cwd = this directory (requires backend/.env via dotenv path below).
require("dotenv").config({ path: "../../backend/.env" });
const fs = require("fs");
const path = require("path");
const { prisma } = require("../../backend/src/shared/lib/db");

const OUT = __dirname;
// Fresh AY labels so §97 clones (2091-2092 .. 2093-2094) are untouched.
const SOURCES = [
  { tag: "A", id: "cmwtfnz860000g2sen0ghce0n", ay: "2094-2095" }, // IT 101 (§97 clean clone)
  { tag: "C", id: "cmws3nac900033wse4p5q2yqk", ay: "2095-2096" }, // IT 4113
];

(async () => {
  const result = {};
  for (const spec of SOURCES) {
    const src = await prisma.Syllabus.findUnique({ where: { id: spec.id }, include: { instructors: true } });
    if (!src) throw new Error(`source ${spec.id} not found`);
    await prisma.Syllabus.deleteMany({ where: { courseId: src.courseId, curriculumId: src.curriculumId, academicYear: spec.ay } });
    const contents = JSON.parse(JSON.stringify(src.contents ?? {}));
    const clone = await prisma.Syllabus.create({
      data: {
        academicYear: spec.ay,
        semester: src.semester,
        yearLevel: src.yearLevel,
        status: "DRAFT",
        archived: false,
        checkedAt: src.checkedAt,
        contents,
        selectedProgramOutcomes: src.selectedProgramOutcomes,
        choiceSelections: src.choiceSelections,
        standardsSnapshot: src.standardsSnapshot,
        templateId: src.templateId,
        courseId: src.courseId,
        curriculumId: src.curriculumId,
        creatorId: src.creatorId,
        isPublic: false,
        publicShareToken: null,
        editLockUserId: null,
        editLockUserName: null,
        editLockExpiresAt: null,
        instructors: { connect: src.instructors.map((i) => ({ id: i.id })) },
      },
    });
    const lp = Array.isArray(contents.learning_plan) ? contents.learning_plan : [];
    const co = Array.isArray(contents.course_outcomes) ? contents.course_outcomes : [];
    result[spec.tag] = {
      sourceId: spec.id,
      cloneId: clone.id,
      academicYear: spec.ay,
      courseCode: (await prisma.Courses.findUnique({ where: { id: src.courseId } }))?.courseCode,
      lpRows: lp.length,
      coRows: co.length,
    };
  }
  fs.writeFileSync(path.join(OUT, "clones.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
})().catch((e) => { console.error("ERR", e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
