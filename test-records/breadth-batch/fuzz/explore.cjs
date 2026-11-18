// DB exploration for the fuzz round — SELECT only.
process.chdir("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend");
const { prisma } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/shared/lib/db/index.js");
const fs = require("fs");

const IDS = [
  "cmweqphg30001u9seyysrzc3i",
  "cmweqs6rl0002u9senxnps20m",
  "cmwh9364l0000emsevbuas6vs",
  "cmwh96yj60001emsefioq8yya",
  "cmwjqxjlz0002eusegqehxcgr",
  "cmwkp160n0008qwse55hqkmna",
  "cmwkp1n7r000aqwsex95gwfzr",
  "cmweqphg30001u9senxnps20m", // U2 id from task — verify existence
];

(async () => {
  try {
    const db = await prisma.$queryRawUnsafe("SELECT current_database() AS db");
    console.log("DB:", JSON.stringify(db));

    const scols = await prisma.$queryRawUnsafe(`SELECT column_name, data_type FROM information_schema.columns WHERE table_name='syllabus' AND table_schema='public' ORDER BY ordinal_position`);
    console.log("SYLLABUS_COLUMNS:", JSON.stringify(scols.map(c=>`${c.column_name}:${c.data_type}`)));
    const syl = await prisma.$queryRawUnsafe(`SELECT * FROM syllabus WHERE id = ANY($1::text[])`, [IDS]);
    console.log("SYLLABI:", JSON.stringify(syl.map(s => ({
      id: s.id, title: s.title, code: s.code, courseCode: s.courseCode, courseTitle: s.courseTitle,
      courseId: s.courseId, updatedAt: s.updatedAt, contentsKeys: s.contents ? Object.keys(s.contents) : null,
      selectedProgramOutcomes: (s.selectedProgramOutcomes||[]).length,
    })), null, 2));

    // Counts of proposals by status (baseline)
    const props = await prisma.$queryRawUnsafe(`SELECT status, count(*)::int AS n FROM syllabus_ai_update GROUP BY status ORDER BY status`);
    console.log("PROPOSAL_COUNTS:", JSON.stringify(props));

    // Book catalog shape: columns of book / book_chunk / book_embedding
    const cols = await prisma.$queryRawUnsafe(`SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_name IN ('book','book_chunk','book_embedding','syllabus') AND table_schema='public' ORDER BY table_name, ordinal_position`);
    const byTable = {};
    for (const c of cols) { (byTable[c.table_name] ||= []).push(`${c.column_name}:${c.data_type}`); }
    console.log("COLUMNS:", JSON.stringify(byTable, null, 2));

    // Books with embeddings + chunks count
    const counts = await prisma.$queryRawUnsafe(`SELECT
      (SELECT count(*)::int FROM book) AS books,
      (SELECT count(DISTINCT "bookId")::int FROM book_embedding) AS books_with_emb,
      (SELECT count(DISTINCT "bookId")::int FROM book_chunk) AS books_with_chunks`);
    console.log("BOOK_COUNTS:", JSON.stringify(counts));
  } catch (e) {
    console.log("ERR", e.message);
  } finally {
    await prisma.$disconnect();
  }
})();
