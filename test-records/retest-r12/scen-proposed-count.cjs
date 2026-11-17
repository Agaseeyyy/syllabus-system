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
  const [c] = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM syllabus_ai_update WHERE status = 'PROPOSED'`);
  console.log("PROPOSED count:", c.n);
  const jobs = ["77ddfdfcc65b843bb388ecfe","a85b2d260293480dc6514a42","42dbc6cd4226132cee82d2ab","a2e3edd36ec996ef6fa87781"];
  const rows = await prisma.$queryRawUnsafe(`SELECT id, status, "requestId", "createdAt" FROM syllabus_ai_update WHERE "requestId" IN (${jobs.map(j=>`'case-${j}'`).join(",")}) ORDER BY "createdAt"`);
  for (const r of rows) console.log(JSON.stringify(r));
  const [d] = await prisma.$queryRawUnsafe(`SELECT "updatedAt", length(contents::text) AS bytes FROM syllabus WHERE id = 'cmweqs6rl0002u9senxnps20m'`);
  console.log("draft:", JSON.stringify(d));
  await prisma.$disconnect();
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
