"use strict";
// §141 — delete the harness-owned clone and re-verify the off-limits source.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const ID = "bookguard141_full_clone";
const SOURCE = "cmwvz3p2n0002gxsea1ptvodo";
const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");

(async () => {
  const source = await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  const before = hash(source);
  const deleted = (await prisma.syllabus.deleteMany({ where: { id: ID } })).count;
  const after = await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  const receipt = { at: new Date().toISOString(), clone: ID, cloneDeleted: deleted === 1,
    source: SOURCE, sourceHashBefore: before, sourceHashAfter: hash(after), sourceUnchanged: before === hash(after) };
  fs.writeFileSync(`${__dirname}/cleanup-receipt.json`, JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
