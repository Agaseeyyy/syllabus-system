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
  console.log("DB:", db.db);

  const [cnt] = await prisma.$queryRawUnsafe("SELECT count(*)::int AS n FROM book");
  console.log("TOTAL BOOKS:", cnt.n);

  console.log("\n=== BOOKS WITH NULL publishYear ===");
  const nullYear = await prisma.$queryRawUnsafe(
    "SELECT id, title, \"publishYear\", \"sourceTags\" FROM book WHERE \"publishYear\" IS NULL ORDER BY title LIMIT 40"
  );
  for (const b of nullYear) console.log(JSON.stringify(b));

  console.log("\n=== OFF-TOPIC CANDIDATES (title/description keyword search) ===");
  const kw = await prisma.$queryRawUnsafe(
    `SELECT id, title, "publishYear", "sourceTags" FROM book
     WHERE lower(title) ~ '(nurs|educat|teach|cook|culinar|recipe|baking|medicine|patient|classroom|pedagog|child|food|nutrition|history|art|music|law|account|agricultur|tourism|hospitality)'
     ORDER BY title LIMIT 60`
  );
  for (const b of kw) console.log(JSON.stringify(b));

  console.log("\n=== STANDARD 3 BOOKS ===");
  const ids = ["cmua6pvec021hfu8kj5qnmfaw","cmu1j0cma018b9g8k0cl0vf4b","cmu7buefd025n7q8k2gc8hutj"];
  const std = await prisma.$queryRawUnsafe(
    `SELECT id, title, "publishYear" FROM book WHERE id IN (${ids.map(i=>`'${i}'`).join(",")})`
  );
  for (const b of std) console.log(JSON.stringify(b));

  await prisma.$disconnect();
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
