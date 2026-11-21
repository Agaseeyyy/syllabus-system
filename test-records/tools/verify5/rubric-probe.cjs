const { prisma } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/shared/lib/db");

function shape(s) {
  if (s == null) return { type: String(s) };
  if (typeof s === "object") {
    return { type: "object/array", isArray: Array.isArray(s), len: Array.isArray(s) ? s.length : Object.keys(s).length, sample: JSON.stringify(s).slice(0, 300) };
  }
  const str = String(s);
  const count = (re) => (str.match(re) || []).length;
  return {
    type: typeof s,
    length: str.length,
    table: count(/<table\b/gi), thead: count(/<thead\b/gi), tbody: count(/<tbody\b/gi),
    tr: count(/<tr\b/gi), th: count(/<th\b/gi), td: count(/<td\b/gi),
    ul: count(/<ul\b/gi), li: count(/<li\b/gi),
    center: count(/text-align:\s*center/gi),
    head: str.slice(0, 900),
    tail: str.slice(-300),
  };
}

(async () => {
  const db = await prisma.$queryRaw`SELECT current_database() as db`;
  console.log("DB", JSON.stringify(db));
  const ids = ["cmweqphg30001u9seyysrzc3i", "cmwkp160n0008qwse55hqkmna", "cmwkp1n7r000aqwsex95gwfzr", "cmwh9364l0000emsevbuas6vs"];
  for (const id of ids) {
    const d = await prisma.syllabus.findUnique({ where: { id }, select: { id: true, contents: true, updatedAt: true } });
    const c = d.contents || {};
    console.log("\n=== DRAFT", id, "updatedAt", d.updatedAt, "===");
    console.log("CONTENT KEYS", Object.keys(c).join(", "));
    for (const k of ["course_assessment_measures", "suggested_additional_references"]) {
      console.log("--", k, JSON.stringify(shape(c[k])));
    }
  }
  console.log("\n=== PROPOSED GROUPS (CAM) ===");
  const props = await prisma.syllabusAiUpdate.findMany({ where: { status: "PROPOSED" }, select: { id: true, syllabusId: true, groups: true, baseUpdatedAt: true, createdAt: true } });
  for (const p of props) {
    const gs = Array.isArray(p.groups) ? p.groups : [];
    console.log("\n--", p.id, p.syllabusId, "created", p.createdAt, "groups", gs.length);
    for (const g of gs) {
      const target = g.targetSection || g.sectionId || g.key || "?";
      const changes = g.changes || g.changedFields || {};
      let v = changes.course_assessment_measures;
      if (v == null && changes && typeof changes === "object") {
        for (const [kk, vv] of Object.entries(changes)) { if (/assessment|rubric/i.test(kk)) v = vv; }
      }
      if (v != null) console.log("   CAM in group", target, JSON.stringify(shape(v)));
      else console.log("   group", target, "keys", Object.keys(changes).slice(0, 8).join(","));
    }
  }
  await prisma.$disconnect();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
