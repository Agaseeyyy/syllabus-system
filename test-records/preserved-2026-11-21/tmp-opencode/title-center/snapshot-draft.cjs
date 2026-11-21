"use strict";
// Read-only snapshot of a draft in the shape submit-case.js expects.
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const fs = require("fs");
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { prisma } = require(path + "/src/shared/lib/db");
const GUARD = "syllabus_catalog_prod_clone_20261103";
const draftId = process.argv[2];
const outFile = process.argv[3] || `/tmp/opencode/retest-r12/draft-${draftId}.json`;
const baseFile = process.argv[4] || null;
if (!draftId) { console.error("usage: node snapshot-draft.js <draftId> [outFile]"); process.exit(2); }
(async () => {
  const [db] = await prisma.$queryRawUnsafe("SELECT current_database() AS db");
  if (db.db !== GUARD) { console.error("WRONG DB:", db.db); process.exit(3); }
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: draftId },
    include: { template: true, courses: true, curriculum: { include: { program: true } } },
  });
  if (!syllabus) { console.error("draft not found"); process.exit(4); }
  // A base snapshot keeps the exact template/course shape the UI payload uses
  // (the raw DB structure and the API projection are not byte-identical).
  const base = baseFile ? JSON.parse(fs.readFileSync(baseFile, "utf8")) : null;
  const snapshot = {
    ...(base ?? {}),
    id: syllabus.id,
    contents: syllabus.contents,
    updatedAt: syllabus.updatedAt,
    standardsRevision: syllabus.standardsSnapshot?.revision ?? base?.standardsRevision ?? undefined,
    academicYear: syllabus.academicYear,
    semester: syllabus.semester,
    yearLevel: syllabus.yearLevel,
    template: base?.template ?? { id: syllabus.template.id, name: syllabus.template.name, structure: syllabus.template.structure },
    courses: { courseCode: syllabus.courses.courseCode, title: syllabus.courses.title, units: syllabus.courses.units },
    programs: syllabus.curriculum?.program ? [{ id: syllabus.curriculum.program.id, name: syllabus.curriculum.program.name }] : (base?.programs ?? []),
  };
  fs.writeFileSync(outFile, JSON.stringify(snapshot));
  console.log(JSON.stringify({ outFile, id: snapshot.id, planRows: (snapshot.contents.learning_plan ?? []).length,
    updatedAt: snapshot.updatedAt, template: snapshot.template.name }, null, 1));
  await prisma.$disconnect();
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
