"use strict";
// Read-only snapshot of the source draft: records updatedAt + md5 of the full
// row (stable-stringified). Used before and after all clone/replay activity to
// prove the source draft was never modified.
require("dotenv/config");
const crypto = require("crypto");
const path = require("path");
const { prisma } = require("../../backend/src/shared/lib/db");

const OUT = __dirname;
const SOURCE_ID = "cmwpebpk50002llsenicbemes";

function stable(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map(k => JSON.stringify(k) + ":" + stable(value[k])).join(",") + "}";
}

(async () => {
  const row = await prisma.syllabus.findUnique({ where: { id: SOURCE_ID } });
  if (!row) throw new Error("source draft not found");
  const md5 = crypto.createHash("md5").update(stable(row)).digest("hex");
  const snapshot = {
    id: row.id,
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    md5,
    capturedAt: new Date().toISOString(),
    row,
  };
  const label = process.argv[2] || "before";
  const file = path.join(OUT, `source-${label}.json`);
  require("fs").writeFileSync(file, JSON.stringify(snapshot, null, 2));
  console.log(JSON.stringify({ label, id: row.id, updatedAt: snapshot.updatedAt, md5, file }));
})().catch(e => { console.error("ERR", e.message); process.exit(1); }).finally(() => prisma.$disconnect());
