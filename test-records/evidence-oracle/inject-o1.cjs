"use strict";
// O1 fixture: on a DISPOSABLE CLONE only, put one thin OA book's canonical
// citation in the Week 15-16 references cell. Source draft is never written.
// Usage: node inject-o1.cjs <CLONE_ID> <ROW_INDEX>
require("dotenv").config({ path: require("node:path").join(__dirname, "../../backend/.env") });
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const { composeCatalogCitation } = require("../../backend/src/modules/ai/references/catalog-format");

const ROOT = __dirname;
const [cloneId, rowArg] = process.argv.slice(2);
if (!cloneId) throw new Error("usage: node inject-o1.cjs <CLONE_ID> [ROW_INDEX]");
const rowIndex = Number(rowArg ?? 9);
const BOOK_ID = "cmusresms00axis8k8t26ijdd"; // Databases and SQL: From 0 to 100 (thin, Zenodo OA)

(async () => {
  const book = await prisma.book.findUnique({ where: { id: BOOK_ID }, include: { authors: true } });
  if (!book) throw new Error("book not found");
  const citation = composeCatalogCitation(book);
  const clone = await prisma.syllabus.findUnique({ where: { id: cloneId } });
  if (!clone) throw new Error("clone not found");
  const before = structuredClone(clone.contents);
  const beforeHash = crypto.createHash("sha256").update(JSON.stringify(before)).digest("hex");
  const lp = structuredClone(before.learning_plan ?? []);
  const row = lp[rowIndex];
  if (!row) throw new Error(`row ${rowIndex} missing`);
  const prior = { week: row.time_frame, refs: row.references, area: String(row.content_area ?? "").slice(0, 200) };
  row.references = citation;
  delete row._referenceMapping; // no stale proposal bindings from earlier runs
  const contents = { ...before, learning_plan: lp };
  await prisma.syllabus.update({ where: { id: cloneId }, data: { contents } });
  const after = await prisma.syllabus.findUnique({ where: { id: cloneId } });
  const result = { cloneId, bookId: BOOK_ID, citation, rowIndex, prior,
    sourceCloneHashBefore: beforeHash, sourceCloneHashAfter: crypto.createHash("sha256").update(JSON.stringify(after.contents)).digest("hex"),
    injectedAt: new Date().toISOString() };
  fs.writeFileSync(path.join(ROOT, "o1-injection.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
})().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
