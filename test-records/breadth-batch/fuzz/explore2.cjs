process.chdir("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend");
const { prisma } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/shared/lib/db/index.js");
const IDS = [
  "cmweqphg30001u9seyysrzc3i","cmweqs6rl0002u9senxnps20m","cmwh9364l0000emsevbuas6vs",
  "cmwh96yj60001emsefioq8yya","cmwjqxjlz0002eusegqehxcgr","cmwkp160n0008qwse55hqkmna","cmwkp1n7r000aqwsex95gwfzr",
];
(async () => {
  try {
    const syl = await prisma.$queryRawUnsafe(`SELECT s.id,
       (s.contents->>'course_code') AS content_code, (s.contents->>'course_title') AS content_title,
       jsonb_array_length(CASE WHEN jsonb_typeof(s.contents->'learning_plan')='array' THEN s.contents->'learning_plan' ELSE '[]'::jsonb END) AS lp_rows,
       length(s.contents->>'course_description') AS desc_len
       FROM syllabus s WHERE s.id = ANY($1::text[])`, [IDS]);
    console.log("SYLLABI:", JSON.stringify(syl.map(s=>({...s, desc:undefined})), null, 2));
    const descs = await prisma.$queryRawUnsafe(`SELECT s.id, left(s.contents->>'course_description', 300) AS desc FROM syllabus s WHERE s.id = ANY($1::text[])`, [IDS]);
    console.log("DESCRIPTIONS:", JSON.stringify(descs, null, 2));
    const counts = await prisma.$queryRawUnsafe(`SELECT
      (SELECT count(*)::int FROM book) AS books,
      (SELECT count(*)::int FROM book WHERE embedding IS NOT NULL) AS books_with_emb,
      (SELECT count(DISTINCT "bookId")::int FROM book_chunk WHERE embedding IS NOT NULL) AS books_with_chunk_emb,
      (SELECT count(*)::int FROM book_chunk) AS chunks`);
    console.log("BOOK_COUNTS:", JSON.stringify(counts));
    // canonical ids used in prior rounds (to EXCLUDE)
    const canon = await prisma.$queryRawUnsafe(`SELECT id,title FROM book WHERE id = ANY($1::text[])`, [["cmtsgcryz0062cz8ky1ao6x74","cmu1j2t6d01al9g8kdbhbzzku"]]);
    console.log("CANONICAL:", JSON.stringify(canon));
  } catch(e) { console.log("ERR", e.message); }
  finally { await prisma.$disconnect(); }
})();
