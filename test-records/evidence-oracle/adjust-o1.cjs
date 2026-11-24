"use strict";
// Clone-only fixture: narrow ONE week's authored topic to a SQL/SELECT scope
// and leave its reference cell empty, so it is an honest still-uncovered week
// with a real thin OA candidate. Source draft is never written.
// Usage: node adjust-o1.cjs <CLONE_ID> <ROW_INDEX>
require("dotenv").config({ path: require("node:path").join(__dirname, "../../backend/.env") });
const fs = require("node:fs");
const path = require("node:path");
const { prisma } = require("../../backend/src/shared/lib/db");

const [cloneId, rowArg] = process.argv.slice(2);
if (!cloneId) throw new Error("usage: node adjust-o1.cjs <CLONE_ID> [ROW_INDEX]");
const rowIndex = Number(rowArg ?? 9);
const TOPIC = "<p><strong>SQL Database Queries and SELECT Statements</strong></p><ul><li>Basic SQL queries with SELECT statements</li><li>Retrieving and filtering rows from relational tables</li></ul>";

(async () => {
  const clone = await prisma.syllabus.findUnique({ where: { id: cloneId } });
  if (!clone) throw new Error("clone not found");
  const contents = structuredClone(clone.contents);
  const lp = contents.learning_plan;
  const row = lp[rowIndex];
  if (!row) throw new Error(`row ${rowIndex} missing`);
  const before = { week: row.time_frame, area: String(row.content_area ?? "").slice(0, 200), refs: row.references };
  row.content_area = TOPIC;
  delete row._sdgMapping;
  delete row._referenceMapping;
  row.references = "";
  await prisma.syllabus.update({ where: { id: cloneId }, data: { contents } });
  const receipt = { cloneId, rowIndex, before, after: { area: TOPIC, refs: "" }, adjustedAt: new Date().toISOString() };
  fs.writeFileSync(path.join(__dirname, "o1-adjustment.json"), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify(receipt, null, 2));
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
