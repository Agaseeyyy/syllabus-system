"use strict";
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const fs = require("fs");
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { prisma } = require(path + "/src/shared/lib/db");
const GUARD = "syllabus_catalog_prod_clone_20261103";
const T = "cmweqs6rl0002u9senxnps20m", S = "cmwhd5bsz0000nysekudhr3ec";
async function guard() {
  const [db] = await prisma.$queryRawUnsafe("SELECT current_database() AS db");
  if (db.db !== GUARD) { console.error("WRONG DB:", db.db); process.exit(3); }
  console.log("DB:", db.db);
}
async function states() {
  const rows = await prisma.$queryRawUnsafe(`SELECT id, archived FROM syllabus WHERE id IN ('${T}','${S}')`);
  for (const r of rows) console.log(JSON.stringify(r));
}
(async () => {
  const mode = process.argv[2] || "status";
  await guard();
  if (mode === "in") {
    await prisma.$transaction([
      prisma.$executeRawUnsafe(`UPDATE syllabus SET archived = true WHERE id = '${S}'`),
      prisma.$executeRawUnsafe(`UPDATE syllabus SET archived = false WHERE id = '${T}'`),
    ]);
  } else if (mode === "out") {
    await prisma.$transaction([
      prisma.$executeRawUnsafe(`UPDATE syllabus SET archived = true WHERE id = '${T}'`),
      prisma.$executeRawUnsafe(`UPDATE syllabus SET archived = NULL WHERE id = '${S}'`),
    ]);
  } else if (mode === "baseline") {
    const [d] = await prisma.$queryRawUnsafe(`SELECT contents, "updatedAt" FROM syllabus WHERE id = '${T}'`);
    fs.writeFileSync("/tmp/opencode/retest-r12/baseline.json", JSON.stringify({ updatedAt: d.updatedAt, contents: d.contents }, null, 1));
    console.log("baseline written | rows:", (d.contents.learning_plan ?? []).length, "| updatedAt:", d.updatedAt);
    await prisma.$disconnect();
    return;
  }
  await states();
  await prisma.$disconnect();
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
