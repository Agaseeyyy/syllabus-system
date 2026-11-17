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
  // discover proposal-ish tables
  const tables = await prisma.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND lower(table_name) LIKE '%proposal%'`
  );
  console.log("proposal tables:", JSON.stringify(tables));
  for (const t of tables) {
    const [c] = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${t.table_name}"`);
    console.log(`  ${t.table_name}: ${c.n} rows`);
    // status distribution if a status column exists
    const cols = await prisma.$queryRawUnsafe(
      `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='${t.table_name}'`
    );
    const names = cols.map(x=>x.column_name);
    if (names.includes("status")) {
      const dist = await prisma.$queryRawUnsafe(`SELECT status, count(*)::int AS n FROM "${t.table_name}" GROUP BY status ORDER BY status`);
      console.log("    status:", JSON.stringify(dist));
    }
  }
  await prisma.$disconnect();
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
