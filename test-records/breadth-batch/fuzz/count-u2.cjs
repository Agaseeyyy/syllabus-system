process.chdir("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend");
const { prisma } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/shared/lib/db/index.js");
(async () => {
  try {
    const q = await prisma.$queryRawUnsafe(`SELECT id,status,"baseUpdatedAt","createdAt", "standardsRevision" FROM syllabus_ai_update WHERE "syllabusId"='cmweqphg30001u9seyysrzc3i' ORDER BY "createdAt" DESC LIMIT 3`);
    console.log("LATEST_IT101_PROPOSALS", JSON.stringify(q, null, 2));
    const u = await prisma.$queryRawUnsafe(`SELECT id,"updatedAt" FROM syllabus WHERE id='cmweqphg30001u9seyysrzc3i'`);
    console.log("DRAFT", JSON.stringify(u));
    const c = await prisma.$queryRawUnsafe(`SELECT status,count(*)::int n FROM syllabus_ai_update GROUP BY status ORDER BY status`);
    console.log("COUNTS", JSON.stringify(c));
  } catch (e) { console.log("ERR", e.message); }
  finally { await prisma.$disconnect(); }
})();
