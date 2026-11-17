"use strict";
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const fs = require("fs");
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { prisma } = require(path + "/src/shared/lib/db");
const GUARD = "syllabus_catalog_prod_clone_20261103";
(async () => {
  const [db] = await prisma.$queryRawUnsafe("SELECT current_database() AS db");
  if (db.db !== GUARD) { console.error("WRONG DB:", db.db); process.exit(3); }
  const cols = await prisma.$queryRawUnsafe(`SELECT column_name FROM information_schema.columns WHERE table_name = 'syllabus_ai_update' ORDER BY ordinal_position`);
  console.log("columns:", cols.map(c=>c.column_name).join(", "));
  const rows = await prisma.$queryRawUnsafe(`SELECT * FROM syllabus_ai_update ORDER BY "createdAt" DESC LIMIT 8`);
  for (const r of rows) console.log(JSON.stringify({id:r.id,status:r.status,requestId:r.requestId,createdAt:r.createdAt,jobId:r.jobId,syllabusId:r.syllabusId}));
  await prisma.$disconnect();
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
