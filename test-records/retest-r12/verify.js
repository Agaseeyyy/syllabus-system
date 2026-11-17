"use strict";
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const fs = require("fs");
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { prisma } = require(path + "/src/shared/lib/db");
(async () => {
  const [db] = await prisma.$queryRawUnsafe("SELECT current_database() AS db");
  if (db.db !== "syllabus_catalog_prod_clone_20261103") { console.error("WRONG DB", db.db); process.exit(3); }
  const rows = await prisma.$queryRawUnsafe(`SELECT id, status, "createdAt", groups FROM syllabus_ai_update WHERE "syllabusId"='cmweqs6rl0002u9senxnps20m' ORDER BY "createdAt" DESC LIMIT 2`);
  for (const r of rows) {
    console.log("PROPOSAL:", r.id, r.status, r.createdAt);
    const g = typeof r.groups === "string" ? JSON.parse(r.groups) : r.groups;
    for (const grp of (g ?? [])) {
      console.log("  group:", grp.name || grp.sectionKey || "?", "| changes:", (grp.changes??[]).length);
      for (const c of (grp.changes ?? [])) {
        console.log(`    row=${c.rowIndex} field=${c.field||c.fieldKey}`);
        console.log(`      before: ${String(c.previousValue??c.before??"").slice(0,110).replace(/\n/g," | ")}`);
        console.log(`      after : ${String(c.proposedValue??c.after??c.value??"").slice(0,160).replace(/\n/g," | ")}`);
      }
    }
  }
  await prisma.$disconnect();
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
