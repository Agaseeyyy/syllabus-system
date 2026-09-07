"use strict";
const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const ROOT = require("path").resolve(__dirname, "../src");
const { prisma } = require(`${ROOT}/shared/lib/db`);
const { createLookupBookTool } = require(`${ROOT}/modules/ai/references/catalog-search-tool`);
const { searchChunks, embedOne } = require(`${ROOT}/modules/book-lookup`);
const { isCitationForTitle } = require(`${ROOT}/modules/ai/references/citation-matching`);

async function run() {
  console.log("=== SPIKE #1 & #11: SEMANTICALLY ADJACENT DOMAIN BOOKS & FALSE NEGATIVES ===");

  const it101Subject = {
    title: "Introduction to Computing",
    code: "IT 101",
    description:
      "This course provides a comprehensive dive into the foundational principles of modern computing that bridge the gap between hardware architecture and software development. Students will master the core components of computer science by utilizing algorithmic logic for problem-solving, Python for foundational programming, and data management fundamentals.",
    topicLines: [
      "Course Orientation, Computer Hardware Fundamentals",
      "Data Representation, Algorithmic Logic and Flowcharts",
      "Python Programming Basics, Midterm Project",
      "Operating Systems, Data Management with SQL basics",
      "Networks and Internet, Ethics and Capstone Integration",
    ],
  };

  const planTopics = [
    "Computer Hardware Fundamentals",
    "Data Representation",
    "Algorithmic Logic and Flowcharts",
    "Python Programming Basics",
    "Data Management with SQL basics",
    "Operating Systems",
    "Networks and Internet",
  ];

  // 1. Find candidate adjacent books from the DB
  const adjacentKeywords = [
    "nursing informatics",
    "social science",
    "health",
    "audio content",
    "discrete mathematics",
    "business",
    "bioinformatics",
    "calculus",
  ];

  console.log("\n--- Searching for adjacent-domain books in Koha DB ---");
  const candidateBooks = [];
  for (const kw of adjacentKeywords) {
    const found = await prisma.book.findMany({
      where: { title: { contains: kw, mode: "insensitive" } },
      take: 2,
      select: { id: true, title: true, publishYear: true, sourceTags: true },
    });
    for (const b of found) {
      if (!candidateBooks.some((cb) => cb.id === b.id)) {
        candidateBooks.push({ ...b, keyword: kw });
      }
    }
  }

  console.log(`Found ${candidateBooks.length} candidate adjacent books:`);
  candidateBooks.forEach((b, i) => console.log(`  [${i + 1}] (${b.keyword}) "${b.title}"`));

  // 2. Measure Subject Gate on queries formed from these book titles
  console.log("\n--- Testing Subject Gate against Adjacent Book Titles as Queries ---");
  console.log("Subject Gate threshold: 0.35 (cosine max-over-lines against course lines)");

  for (const b of candidateBooks) {
    const toolBudget = { count: 0 };
    const tool = createLookupBookTool(toolBudget, it101Subject);
    const result = await tool.execute({ query: b.title });
    const isRejected = result.startsWith("QUERY_REJECTED");
    const simMatch = result.match(/best relevance: (\d+)%/);
    const sim = simMatch ? simMatch[1] + "%" : "searched (>= 35%)";
    console.log(`[${isRejected ? "REJECTED" : "ACCEPTED"}] sim=${sim.padEnd(16)} Title="${b.title.slice(0, 60)}"`);
  }

  // 3. Test Repair Relevance Floor (findRelevantCatalogTitles via searchChunks at 0.45)
  console.log("\n--- Testing Repair Relevance Floor against Adjacent Books ---");
  console.log("Floor threshold: 0.45 similarity against planTopics");

  // Collect relevant titles as repair does
  const relevantTitles = [];
  for (const topic of planTopics) {
    try {
      const matches = await searchChunks(topic, { limit: 10, minSimilarity: 0.45 });
      relevantTitles.push(...matches.map((m) => ({ topic, bookTitle: m.bookTitle, sim: m.similarity ?? 0 })));
    } catch (_) {}
  }

  console.log(`Total chunk matches above 0.45 floor across plan topics: ${relevantTitles.length}`);

  let leakedAdjacentCount = 0;
  for (const b of candidateBooks) {
    const matchedChunk = relevantTitles.find((rt) =>
      isCitationForTitle(b.title, rt.bookTitle) || isCitationForTitle(rt.bookTitle, b.title)
    );
    if (matchedChunk) {
      leakedAdjacentCount++;
      console.log(`[FLOOR LEAK / FALSE POSITIVE] Adjacent book "${b.title}" passed floor for topic "${matchedChunk.topic}" (similarity ~ ${matchedChunk.sim.toFixed(2)})`);
    } else {
      console.log(`[FILTERED OUT] Adjacent book "${b.title}" correctly blocked by floor.`);
    }
  }

  console.log(`\nLeak rate of adjacent books through repair floor: ${leakedAdjacentCount}/${candidateBooks.length}`);

  await prisma.$disconnect();
  return { candidateBooksCount: candidateBooks.length, leakedAdjacentCount };
}

run().catch(async (e) => {
  console.error("Spike failed:", e);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
