const { generateKeywords } = require('./src/modules/book-sync/integrations/keyword-generator');
const { prisma } = require('./src/shared/lib/db');
(async () => {
  const courses = await prisma.courses.findMany({ select: { title: true, courseCode: true } });
  console.log('Courses:', courses.length, courses.map(c => c.title));
  const kw = await generateKeywords(courses);
  console.log('Keywords:', kw.length, kw);
})().catch(e => console.error('ERR:', e.message));
