const BASE = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const { prisma } = require(BASE + "/src/shared/lib/db");
const { parseHtmlToParagraphs } = require(BASE + "/src/modules/templates/builder/html-parse");
const { ensureTableWrappers } = require(BASE + "/src/shared/utils/table-wrappers");
const { unexpiredProposals } = require(BASE + "/src/modules/ai/generation/proposal-service");

const shape = (s) => {
  const str = String(s ?? "");
  const count = (re) => (str.match(re) || []).length;
  return {
    len: str.length,
    table: count(/<table\b/gi), thead: count(/<thead\b/gi), tbody: count(/<tbody\b/gi),
    th: count(/<th\b/gi), td: count(/<td\b/gi), center: count(/text-align:\s*center/gi),
  };
};

(async () => {
  const db = await prisma.$queryRaw`SELECT current_database() as db`;
  console.log("DB_GUARD", JSON.stringify(db));
  if (db[0]?.db !== "syllabus_catalog_prod_clone_20261103") throw new Error("WRONG DB");

  for (const [label, id] of [
    ["IT101 (generated, wrapper-less)", "cmweqphg30001u9seyysrzc3i"],
    ["ITA315 (imported baseline)", "cmwh9364l0000emsevbuas6vs"],
  ]) {
    const d = await prisma.syllabus.findUnique({ where: { id }, select: { contents: true, updatedAt: true } });
    const html = d.contents.course_assessment_measures;
    console.log("\n=== " + label + " " + id + " updatedAt=" + d.updatedAt + " ===");
    console.log("RAW_STORED", JSON.stringify(shape(html)));
    const wrapped = ensureTableWrappers(html);
    console.log("AFTER_WRAP", JSON.stringify(shape(wrapped)));
    const blocks = parseHtmlToParagraphs(html); // read-time normalization lives inside
    const tables = blocks.filter((b) => b.type === "table");
    console.log("EXPORT_BLOCKS total=" + blocks.length + " table_blocks=" + tables.length);
    console.log("EXPORT_TABLE_SHAPES", JSON.stringify(tables.map((t) => ({ rows: (t.rows || []).length, cells: (t.rows || []).reduce((n, r) => n + (r.cells || []).length, 0) }))));
    console.log("IDEMPOTENT", ensureTableWrappers(wrapped) === wrapped);
    const txt = JSON.stringify(blocks);
    console.log("CRITERIA_TEXT_PRESENT", txt.includes("Criteria"));
  }

  console.log("\n=== PENDING LIST FILTER (IT 101) ===");
  const records = await prisma.syllabusAiUpdate.findMany({
    where: { syllabusId: "cmweqphg30001u9seyysrzc3i", status: "PROPOSED" },
    orderBy: { createdAt: "desc" }, take: 50,
  });
  const kept = unexpiredProposals(records).slice(0, 5);
  console.log("PROPOSED rows fetched=" + records.length + " kept_after_filter=" + kept.length);
  console.log("FETCHED", JSON.stringify(records.map((r) => ({ id: r.id, expiresAt: r.expiresAt, appliedGroupIds: r.appliedGroupIds }))));
  console.log("KEPT", JSON.stringify(kept.map((p) => ({ id: p.proposalId, expiresAt: p.expiresAt }))));
  await prisma.$disconnect();
})().catch((e) => { console.error("ERR", e.stack); process.exit(1); });
