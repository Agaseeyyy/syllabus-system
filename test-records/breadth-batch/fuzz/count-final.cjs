process.chdir("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend");
const { prisma } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/shared/lib/db/index.js");
(async () => {
  try {
    const r = await prisma.$queryRawUnsafe(`SELECT status,count(*)::int n FROM syllabus_ai_update GROUP BY status ORDER BY status`);
    console.log("PROPOSAL_COUNTS", JSON.stringify(r));
    const q = await prisma.$queryRawUnsafe(`SELECT id,status,"baseUpdatedAt","createdAt" FROM syllabus_ai_update WHERE "syllabusId"='cmweqs6rl0002u9senxnps20m' ORDER BY "createdAt" DESC LIMIT 4`);
    console.log("LATEST_U1", JSON.stringify(q));
    const u = await prisma.$queryRawUnsafe(`SELECT id,"updatedAt" FROM syllabus WHERE id='cmweqs6rl0002u9senxnps20m'`);
    console.log("DRAFT", JSON.stringify(u));
  } catch (e) { console.log("ERR", e.message); }
  finally { await prisma.$disconnect(); }
})();
