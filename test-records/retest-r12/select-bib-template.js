"use strict";
// SELECT-only: find templates whose structure has a references entry with
// referencePurpose "additional", plus the derived allowsIndependentWeeklySources
// value, and whether any syllabus draft exists on each.
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const fs = require("fs");
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { prisma } = require(path + "/src/shared/lib/db");
const { allowsIndependentWeeklySources } = require(path + "/src/modules/templates/structure/semantic-mappings");
const GUARD = "syllabus_catalog_prod_clone_20261103";
(async () => {
  const [db] = await prisma.$queryRawUnsafe("SELECT current_database() AS db");
  if (db.db !== GUARD) { console.error("WRONG DB:", db.db); process.exit(3); }
  console.log("DB:", db.db);
  const templates = await prisma.$queryRawUnsafe(`SELECT id, name, status, version, structure FROM template ORDER BY "updatedAt" DESC`);
  console.log("templates:", templates.length);
  for (const t of templates) {
    const entries = [...(t.structure?.variables ?? []), ...(t.structure?.loops ?? [])]
      .filter(e => e.resourceContent !== "tools" && (e.semantic?.role === "references" || ["references", "mixed"].includes(e.resourceContent)))
      .map(e => ({ name: e.name, role: e.semantic?.role, resourceContent: e.resourceContent, confirmed: e.semantic?.confirmed, referencePurpose: e.referencePurpose }));
    const syllabi = await prisma.$queryRawUnsafe(
      `SELECT id, archived, status, "updatedAt", ("contents" IS NOT NULL) AS has_contents FROM syllabus WHERE "templateId" = $1 ORDER BY "updatedAt" DESC`, t.id);
    console.log(JSON.stringify({
      template: { id: t.id, name: t.name, status: t.status, version: t.version },
      referenceEntries: entries,
      allowsIndependentWeeklySources: allowsIndependentWeeklySources(t.structure),
      syllabi: syllabi.map(s => ({ id: s.id, archived: s.archived, status: s.status, updatedAt: s.updatedAt, hasContents: s.has_contents })),
    }, null, 1));
  }
  await prisma.$disconnect();
})().catch(async e => { console.error(e); try { await prisma.$disconnect(); } catch (_) {} process.exit(1); });
