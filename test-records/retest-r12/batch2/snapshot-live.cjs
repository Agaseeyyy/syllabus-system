const fs = require("fs");
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { prisma } = require(path + "/src/shared/lib/db");
(async () => {
  const GUARD = "syllabus_catalog_prod_clone_20261103";
  const [db] = await prisma.$queryRawUnsafe("SELECT current_database() AS db");
  if (db.db !== GUARD) { console.error("WRONG DB", db.db); process.exit(3); }
  const d = await prisma.syllabus.findUnique({ where: { id: "cmweqs6rl0002u9senxnps20m" }, include: { template: true, courses: true } });
  const snap = { id: d.id, contents: d.contents, updatedAt: d.updatedAt.toISOString(), template: d.template, courses: d.courses, programs: d.programs, academicYear: d.academicYear, semester: d.semester, yearLevel: d.yearLevel, standardsRevision: d.standardsRevision };
  const out = "/tmp/opencode/retest-r12/batch2/draft-live.json";
  fs.writeFileSync(out, JSON.stringify(snap));
  console.log("wrote", out, "updatedAt", snap.updatedAt, "contentsSHA-simple", require("crypto").createHash("sha256").update(JSON.stringify(snap.contents)).digest("hex").slice(0,12));
  await prisma.$disconnect();
})().catch(e => { console.error(e.message); process.exit(1); });
