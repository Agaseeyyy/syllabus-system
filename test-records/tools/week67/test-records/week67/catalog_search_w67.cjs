"use strict";
process.env.DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:5432/syllabus_catalog_prod_clone_20261103";
const path = '/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules';
const { prisma } = require(path + '/../shared/lib/db');
const { discoverCandidates, findBooksByVectorSimilarity } = require(path + '/book-lookup');
const { CATALOG_SOURCE_TAGS } = require(path + '/ai/references/constants');

const TOPIC = "Stakeholder Needs Assessment and Evaluation of Scholarly Works; Needs assessment techniques and instruments; Translating user needs into requirements and evaluation criteria; Evaluating and assessing published scholarly works in computing; Critical appraisal of research quality and relevance";
const COURSE = "METHODS OF RESEARCH IN COMPUTING";
const TOPIC_TEXT = "Stakeholder Needs Assessment and Evaluation of Scholarly Works Needs assessment techniques and instruments Translating user needs into requirements and evaluation criteria Evaluating and assessing published scholarly works in computing Critical appraisal of research quality and relevance";
const CONTEXT = [COURSE, TOPIC_TEXT, TOPIC].filter(Boolean).join(". ");

(async () => {
  let result;
  try {
    result = await discoverCandidates(TOPIC, {
      sourceTags: CATALOG_SOURCE_TAGS,
      limitPerPool: 10,
      chunkLimit: 10,
      vectorSearch: findBooksByVectorSimilarity,
      contextQuery: CONTEXT,
      excludeBookIds: [],
    });
  } catch (e) {
    console.error('discoverCandidates failed:', e && e.message);
    process.exit(2);
  }
  console.log('STATUS:', JSON.stringify(result.status));
  console.log('METRICS:', JSON.stringify(result.metrics));
  console.log('CANDIDATES:', (result.candidates || []).length);
  (result.candidates || []).slice(0, 10).forEach((b, i) => {
    const desc = String(b.description || '').replace(/\s+/g, ' ').slice(0, 200);
    const toc = (b.rawData && b.rawData.tableOfContents) ? String(JSON.stringify(b.rawData.tableOfContents)).replace(/\s+/g,' ').slice(0,200) : '';
    console.log(`\n[${i}] id=${b.id}`);
    console.log(`  title=${b.title} | year=${b.publishYear} | tags=${JSON.stringify(b.sourceTags)} | sim=${b.similarity}`);
    console.log(`  desc=${desc}`);
    console.log(`  toc=${toc}`);
  });
  await prisma.$disconnect();
})();
