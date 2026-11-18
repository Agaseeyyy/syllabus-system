process.chdir("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend");
const { prisma } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/shared/lib/db/index.js");
const fs = require("fs");
(async () => {
  try {
    const rows = await prisma.$queryRawUnsafe(`SELECT DISTINCT b.id, b.title FROM book b
      WHERE b.embedding IS NOT NULL AND EXISTS (SELECT 1 FROM book_chunk c WHERE c."bookId"=b.id)`);
    fs.writeFileSync("/tmp/opencode/fuzz/all-book-titles.json", JSON.stringify(rows, null, 2));
    console.log("titles", rows.length);
  } catch(e) { console.log("ERR", e.message); }
  finally { await prisma.$disconnect(); }
})();
