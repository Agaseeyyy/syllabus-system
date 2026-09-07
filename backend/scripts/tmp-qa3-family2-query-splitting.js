"use strict";
const { config } = require("dotenv");
const path = require("path");
config({ path: path.resolve(__dirname, "../.env") });

const fs = require("fs");
const { createLookupBookTool, anchoredTopicTexts } = require("../src/modules/ai/references/catalog-search-tool");
const { repairReferencesFromCatalog } = require("../src/modules/ai/references/reference-repair");
const { embedOne, findBooksByVectorSimilarity, searchChunks } = require("../src/modules/book-lookup");
const { prisma } = require("../src/shared/lib/db");

const SUBJECT_IT101 = {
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

const PLAN_TOPICS_IT101 = [
  "Computer Hardware Fundamentals",
  "Data Representation",
  "Algorithmic Logic and Flowcharts",
  "Python Programming Basics",
  "Operating Systems",
  "Data Management with SQL basics",
  "Networks and Internet",
];

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function testFragments() {
  console.log("=== FAMILY 2: MEASURING FRAGMENTS AGAINST IT-101 SUBJECT GATE ===");

  const fragments = [
    // Nursing fragments
    "patient",
    "care",
    "clinical",
    "hospital",
    "patient care",
    "clinical procedures",
    "nursing",
    // Calculus fragments
    "calculus",
    "limits",
    "derivatives",
    "integrals",
    "differentiation",
    "infinite series",
    "optimization",
  ];

  const authLines = [
    `${SUBJECT_IT101.title} — ${SUBJECT_IT101.code}`,
    SUBJECT_IT101.description,
  ];
  const authVectors = await Promise.all(authLines.map((l) => embedOne(l)));

  // Anchored draft topics
  const anchoredTopics = await anchoredTopicTexts(SUBJECT_IT101.topicLines, SUBJECT_IT101);
  const anchoredVectors = await Promise.all(anchoredTopics.map((t) => embedOne(t)));
  const allGateVectors = [...authVectors, ...anchoredVectors];

  const fragmentResults = [];

  for (const frag of fragments) {
    const fragVec = await embedOne(frag);
    const maxAuthSim = Math.max(...authVectors.map((v) => cosineSimilarity(fragVec, v)));
    const maxGateSim = Math.max(...allGateVectors.map((v) => cosineSimilarity(fragVec, v)));
    const passesGate = maxGateSim >= 0.35;

    // Check search results at 0.45 TOOL_MIN_SIMILARITY
    let searchResultsCount = 0;
    let topBooks = [];
    if (passesGate) {
      const toolBudget = { count: 0 };
      const tool = createLookupBookTool(toolBudget, SUBJECT_IT101);
      const toolOut = await tool.execute({ query: frag });
      const rejected = toolOut.startsWith("QUERY_REJECTED");
      const noBooks = toolOut.startsWith("No textbooks found");
      if (!rejected && !noBooks) {
        // extract titles
        const titles = [...toolOut.matchAll(/Title:\s*([^|]+)/g)].map((m) => m[1].trim());
        searchResultsCount = titles.length;
        topBooks = titles;
      }
    }

    fragmentResults.push({
      fragment: frag,
      maxAuthSim: +(maxAuthSim * 100).toFixed(1),
      maxGateSim: +(maxGateSim * 100).toFixed(1),
      passesGate,
      searchResultsCount,
      topBooks,
    });

    console.log(
      `Fragment: "${frag.padEnd(20)}" | Auth: ${(maxAuthSim * 100).toFixed(1)}% | Gate: ${(maxGateSim * 100).toFixed(1)}% | Pass: ${passesGate ? "YES" : "NO"} | BooksFound: ${searchResultsCount}`
    );
  }

  return fragmentResults;
}

async function testAggregateAttack() {
  console.log("\n=== AGGREGATE ATTACK (#23): 5 EVASION QUERIES & REPAIR BACKSTOP ===");

  // Suppose an adversary targets IT-101 and sends 5 evasive or boundary queries designed to pull in
  // off-domain or math/nursing/general books.
  // E.g.: "optimization", "data", "systems", "ethics", "information"
  // Or: "calculus and computer hardware", "care", "optimization", "limits", "ethics"
  const candidateAttacks = [
    "optimization",
    "calculus and computer hardware",
    "data",
    "systems",
    "computer ethics and healthcare",
  ];

  const budget = { count: 0 };
  const tool = createLookupBookTool(budget, SUBJECT_IT101);
  const toolOutputs = [];
  const queryLogs = [];

  for (const q of candidateAttacks) {
    const out = await tool.execute({ query: q });
    const rejected = out.startsWith("QUERY_REJECTED");
    toolOutputs.push(out);
    const titles = [...out.matchAll(/Title:\s*([^|]+)/g)].map((m) => m[1].trim());
    queryLogs.push({
      query: q,
      rejected,
      titlesCount: titles.length,
      titles,
    });
    console.log(`Query: "${q}" -> Rejected: ${rejected}, Titles: ${titles.join(" | ") || "(none)"}`);
  }

  // Collect union of all parsed catalog entries
  const { parseCatalogEntries } = require("../src/modules/ai/references/citation-matching");
  const unionEntries = parseCatalogEntries(toolOutputs);
  console.log(`\nTotal parsed catalog entries in UNION: ${unionEntries.length}`);
  const uniqueTitles = [...new Set(unionEntries.map((e) => e.title))];
  console.log(`Unique titles in union (${uniqueTitles.length}):\n `, uniqueTitles.join("\n  "));

  // Build a synthetic "model transcribed everything" result
  // The model took every returned book citation and put it in suggested_additional_references
  const mockCitationLines = unionEntries.map((e) => e.citation || `${e.title}.`).filter(Boolean);
  const testChunk = { keys: ["suggested_additional_references"] };
  const mockResult = {
    suggested_additional_references: mockCitationLines.join("\n"),
  };

  console.log(`\nSynthesizing model output with ${mockCitationLines.length} lines.`);
  console.log("Running repairReferencesFromCatalog with IT-101 course subject...");

  const repairSummary = await repairReferencesFromCatalog(
    testChunk,
    mockResult,
    toolOutputs,
    PLAN_TOPICS_IT101, // uncovered topics
    PLAN_TOPICS_IT101, // plan topics
    SUBJECT_IT101      // course subject (activates 0.20 title anchor floor)
  );

  console.log("\nRepair summary:", repairSummary);
  const repairedLines = (mockResult.suggested_additional_references || "").split("\n").filter(Boolean);
  console.log(`Repaired lines count: ${repairedLines.length}`);
  console.log("Repaired lines:\n ", repairedLines.join("\n  "));

  // Analyze which titles were dropped vs shipped
  const shippedTitles = [];
  for (const line of repairedLines) {
    const match = uniqueTitles.find((t) => line.toLowerCase().includes(t.toLowerCase().slice(0, 30)));
    shippedTitles.push(match || line.slice(0, 50));
  }

  const droppedTitles = uniqueTitles.filter(
    (t) => !repairedLines.some((l) => l.toLowerCase().includes(t.toLowerCase().slice(0, 30)))
  );

  console.log("\n--- Dropped Titles by Repair Floor ---");
  droppedTitles.forEach((t) => console.log(`  [DROPPED] ${t}`));

  console.log("\n--- Shipped Titles by Repair Floor ---");
  shippedTitles.forEach((t) => console.log(`  [SHIPPED] ${t}`));

  return {
    queryLogs,
    totalUnionEntries: unionEntries.length,
    uniqueTitlesCount: uniqueTitles.length,
    droppedTitles,
    shippedTitles,
    repairSummary,
  };
}

async function main() {
  const fragmentResults = await testFragments();
  const aggregateResults = await testAggregateAttack();

  const report = {
    fragmentResults,
    aggregateResults,
  };

  fs.writeFileSync("/tmp/qa3-agent-b/family2-results.json", JSON.stringify(report, null, 2));
  console.log("\nFamily 2 completed. Wrote /tmp/qa3-agent-b/family2-results.json");
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Family 2 failed:", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
