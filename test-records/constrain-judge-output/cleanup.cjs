"use strict";
// Remove only §136 throwaway clones. Never touches the seed or any user draft.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const IDS = ["constrain136_L1_fullauto", "constrain136_L2_fillauto", "constrain136_L3_spare"];
const SEED = "oracle_smoke_web3_20261125";
(async () => {
  const before = await prisma.syllabus.findUnique({ where: { id: SEED }, include: { instructors: true } });
  const hash = x => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
  const deleted = await prisma.syllabus.deleteMany({ where: { id: { in: IDS } } });
  const remaining = await prisma.syllabus.count({ where: { id: { in: IDS } } });
  const after = await prisma.syllabus.findUnique({ where: { id: SEED }, include: { instructors: true } });
  const receipt = { deleted: deleted.count, remaining, seedUnchanged: hash(before) === hash(after), at: new Date().toISOString() };
  fs.writeFileSync(path.join(__dirname, "cleanup.json"), JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
