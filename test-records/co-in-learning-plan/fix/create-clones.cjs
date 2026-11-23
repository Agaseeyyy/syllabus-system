"use strict";
// Fix verification artifacts: create three fresh disposable DRAFT clones.
// No source draft is modified, no proposal is applied, no ai_config/settings change.
// Run with cwd = backend/ so backend/.env supplies DATABASE_URL.
require("dotenv/config");
const fs = require("fs");
const path = require("path");
const { prisma } = require("../../../backend/src/shared/lib/db");

const OUT = __dirname;
const SOURCES = [
  // Clean DLO baseline: CO-prefix paragraphs stripped, so L1 (full/auto) can
  // only acquire CO text through the generation path under test.
  { tag: "A", id: "cmwtd4ytm0002sgse0jeslmay", ay: "2091-2092", cleanDlo: true },  // IT 101
  { tag: "B", id: "cmwr92abv00017useulr8rafz", ay: "2092-2093", cleanDlo: false }, // ITA 315
  { tag: "C", id: "cmws3nac900033wse4p5q2yqk", ay: "2093-2094", cleanDlo: false }, // IT 4113
];

const stripCoPrefix = (html) =>
  String(html ?? "").replace(/<p>\s*<strong>CO\d+[.:][^<]*<\/strong>[\s\S]*?<\/p>/gi, "").trim();

(async () => {
  const result = {};
  for (const spec of SOURCES) {
    const src = await prisma.Syllabus.findUnique({ where: { id: spec.id }, include: { instructors: true } });
    if (!src) throw new Error(`source ${spec.id} not found`);
    // Only ever delete our own disposable clone with the same AY.
    await prisma.Syllabus.deleteMany({ where: { courseId: src.courseId, curriculumId: src.curriculumId, academicYear: spec.ay } });
    const contents = JSON.parse(JSON.stringify(src.contents ?? {}));
    let cleanedRows = 0;
    if (spec.cleanDlo && Array.isArray(contents.learning_plan)) {
      contents.learning_plan = contents.learning_plan.map((row) => {
        const before = String(row?.desired_learning_outcomes ?? "");
        const after = stripCoPrefix(before);
        if (after !== before.trim()) cleanedRows++;
        return { ...row, desired_learning_outcomes: after };
      });
    }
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
      cleanedDloRows: cleanedRows,
      firstDloHasCO: /CO\d+/i.test(String(lp[0]?.desired_learning_outcomes ?? "")),
      anyDloHasCO: lp.filter((row) => /CO\s?\d+/i.test(String(row?.desired_learning_outcomes ?? ""))).length,
    };
    fs.writeFileSync(path.join(OUT, `source-${spec.tag}-draft.json`), JSON.stringify(src, null, 2));
  }
  fs.writeFileSync(path.join(OUT, "clones.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
})().catch((e) => { console.error("ERR", e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
