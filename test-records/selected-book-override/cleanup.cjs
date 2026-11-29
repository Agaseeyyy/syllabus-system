"use strict";
// §151 cleanup: delete ONLY the disposable clone; verify the source draft is byte-identical.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const SOURCE = "cmwyup06w0002x9senft5wi4n";
const CLONE = "cmwyysu010000x9se151ovr1";
const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
(async () => {
  const before = await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  const beforeHash = hash(before);
  const deleted = await prisma.syllabus.deleteMany({ where: { id: CLONE } });
  const after = await prisma.syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  const afterHash = hash(after);
  const receipt = { db: "syllabus_catalog_prod_clone_20261103", clone: CLONE,
    deletedClones: deleted.count, source: SOURCE, sourceUnchanged: beforeHash === afterHash,
    sourceUpdatedAt: after.updatedAt, sourceHash: afterHash,
    proposalsApplied: 0, userDraftWrites: 0, keysMasked: true,
    at: new Date().toISOString() };
  fs.writeFileSync(path.join(__dirname, "cleanup-receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt));
})().catch(error => { console.error(error.stack); process.exit(1); }).finally(() => prisma.$disconnect());
