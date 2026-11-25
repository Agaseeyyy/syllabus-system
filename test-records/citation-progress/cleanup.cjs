"use strict";
// Delete ONLY the harness-owned clones; verify the source seed is unchanged.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend/.env" });
const fs = require("node:fs");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const ROOT = __dirname;
const receipt = JSON.parse(fs.readFileSync(`${ROOT}/clones.json`, "utf8"));
const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");

(async () => {
  const result = { at: new Date().toISOString(), deleted: [], remaining: [] };
  for (const id of receipt.clonesCreated) {
    const count = await prisma.syllabus.deleteMany({ where: { id } });
    result.deleted.push({ id, count });
  }
  for (const id of receipt.clonesCreated) {
    result.remaining.push({ id, present: Boolean(await prisma.syllabus.findUnique({ where: { id } })) });
  }
  const seed = await prisma.syllabus.findUnique({ where: { id: receipt.source }, include: { instructors: true } });
  result.sourceUnchanged = Boolean(seed) && hash(seed) === receipt.sourceHashBefore;
  fs.writeFileSync(`${ROOT}/cleanup.json`, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
