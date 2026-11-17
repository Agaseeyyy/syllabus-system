"use strict";
// SELECT-only: locate the proposal table and count by status (observation, no writes).
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const fs = require("fs");
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { prisma } = require(path + "/src/shared/lib/db");
(async () => {
  const [db] = await prisma.$queryRawUnsafe("SELECT current_database() AS db");
  console.log("DB:", db.db);
  const tables = await prisma.$queryRawUnsafe(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name ILIKE '%proposal%'");
  console.log("tables:", JSON.stringify(tables));
  for (const { table_name } of tables) {
    const q = `SELECT status, COUNT(*)::int AS n FROM "${table_name}" GROUP BY status ORDER BY status`;
    try {
      const rows = await prisma.$queryRawUnsafe(q);
      console.log(table_name, JSON.stringify(rows));
    } catch (e) { console.log(table_name, "ERR", e.message.split("\n").pop()); }
  }
  await prisma.$disconnect();
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
