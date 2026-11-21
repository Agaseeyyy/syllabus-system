"use strict";
process.env.DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:5432/syllabus_catalog_prod_clone_20261103";
const path = '/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules';
const { prisma } = require(path + '/../shared/lib/db');
const { discoverCandidates, findBooksByVectorSimilarity, embedOne } = require(path + '/book-lookup');
const { CATALOG_SOURCE_TAGS } = require(path + '/ai/references/constants');

const TOPIC = "Professional Standards, Ethics, and Societal Impact; Professional codes of conduct and computing standards; Intellectual property, privacy, and responsible data use; Digital inclusion and accessibility considerations; Societal and economic impact of computing";
const COURSE = "Introduction to computing"; // course title from draft
const CONTEXT = [COURSE, TOPIC].join(". ");

(async () => {
  let result;
  try {
    result = await discoverCandidates(TOPIC, {
      sourceTags: CATALOG_SOURCE_TAGS,
      limitPerPool: 10,
      chunkLimit: 10,
      vectorSearch: findBooksByVectorSimilarity,
      contextQuery: CONTEXT,
    });
  } catch (e) {
    console.error('discoverCandidates failed:', e && e.message);
    process.exit(2);
  }
  console.log('STATUS:', JSON.stringify(result.status));
  console.log('METRICS:', JSON.stringify(result.metrics));
  console.log('CANDIDATES:', (result.candidates || []).length);
  (result.candidates || []).slice(0, 20).forEach((b, i) => {
    const desc = String(b.description || '').replace(/\s+/g, ' ').slice(0, 160);
    const toc = (b.rawData && b.rawData.tableOfContents) ? String(JSON.stringify(b.rawData.tableOfContents)).replace(/\s+/g,' ').slice(0,120) : '';
    console.log(`\n[${i}] id=${b.id}\n  title=${b.title} | year=${b.publishYear} | tags=${JSON.stringify(b.sourceTags)} | sim=${b.similarity}\n  desc=${desc}\n  toc=${toc}`);
  });
  await prisma.$disconnect();
})();
