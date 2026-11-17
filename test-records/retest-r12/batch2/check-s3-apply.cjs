const fs = require("fs");
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { prisma } = require(path + "/src/shared/lib/db");
const crypto = require("crypto");
(async () => {
  const GUARD = "syllabus_catalog_prod_clone_20261103";
  const [db] = await prisma.$queryRawUnsafe("SELECT current_database() AS db");
  if (db.db !== GUARD) { console.error("WRONG DB", db.db); process.exit(3); }
  const d = await prisma.syllabus.findUnique({ where: { id: "cmweqs6rl0002u9senxnps20m" } });
  const refs = d.contents.learning_plan[3].references || "";
  const sha = crypto.createHash("sha256").update(refs).digest("hex");
  console.log("Post-apply refs bytes:", Buffer.byteLength(refs, "utf8"), "SHA:", sha);
  console.log("contains 'data center':", /data center/i.test(refs));
  console.log("contains 'Cisco data center fundamentals':", /Cisco data center fundamentals/i.test(refs));
  console.log("contains 'Packet Tracer':", /Packet Tracer/i.test(refs));
  console.log("contains 'Routing & Switching':", /Routing\s*&\s*Switching/i.test(refs));
  const pre = JSON.parse(fs.readFileSync("/tmp/opencode/retest-r12/batch2/s3-pre-apply-state.json", "utf8"));
  console.log("refs identical to pre-apply:", refs === pre.references);
  console.log("draft updatedAt:", d.updatedAt.toISOString());
  await prisma.$disconnect();
})().catch(e => { console.error(e.message); process.exit(1); });
