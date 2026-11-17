"use strict";
// Guarded two-row archive toggle for the sibling-draft case.
// sibling-in:  main archived=true,  sibling archived=false
// sibling-out: main archived=false, sibling archived=true  (original state)
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const fs = require("fs");
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { prisma } = require(path + "/src/shared/lib/db");
const GUARD = "syllabus_catalog_prod_clone_20261103";
const MAIN = "cmweqs6rl0002u9senxnps20m";
const SIB = "cmwhd5bsz0000nysekudhr3ec";
const mode = process.argv[2];
if (!["sibling-in", "sibling-out", "status"].includes(mode)) { console.error("usage: node toggle-sibling.js sibling-in|sibling-out|status"); process.exit(2); }
(async () => {
  const [db] = await prisma.$queryRawUnsafe("SELECT current_database() AS db");
  if (db.db !== GUARD) { console.error("WRONG DB:", db.db); process.exit(3); }
  if (mode === "sibling-in") {
    await prisma.$transaction([
      prisma.$executeRawUnsafe("UPDATE syllabus SET archived = true WHERE id = $1", MAIN),
      prisma.$executeRawUnsafe("UPDATE syllabus SET archived = false WHERE id = $1", SIB),
    ]);
  } else if (mode === "sibling-out") {
    // Archive the sibling FIRST: the partial unique index forbids two active
    // syllabi for the same course/curriculum/year, so unarchiving the main
    // while the sibling is still active would violate it.
    await prisma.$transaction([
      prisma.$executeRawUnsafe("UPDATE syllabus SET archived = true WHERE id = $1", SIB),
      prisma.$executeRawUnsafe("UPDATE syllabus SET archived = false WHERE id = $1", MAIN),
    ]);
  }
  const rows = await prisma.$queryRawUnsafe("SELECT id, archived FROM syllabus WHERE id IN ($1,$2)", MAIN, SIB);
  console.log(mode, JSON.stringify(rows));
  await prisma.$disconnect();
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
