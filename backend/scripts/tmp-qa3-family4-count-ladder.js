"use strict";
const { config } = require("dotenv");
const path = require("path");
config({ path: path.resolve(__dirname, "../.env") });

const fs = require("fs");
const { prisma } = require("../src/shared/lib/db");
const { formatCatalogBooks } = require("../src/modules/ai/references/catalog-format");
const { repairReferencesFromCatalog } = require("../src/modules/ai/references/reference-repair");
const { verifyReferencesCoverage } = require("../src/modules/ai/references/reference-verification");
const { searchChunks } = require("../src/modules/book-lookup");

const SUBJECT_IT101 = {
  title: "Introduction to Computing",
  code: "IT 101",
  description:
    "This course provides a comprehensive dive into the foundational principles of modern computing that bridge the gap between hardware architecture and software development. Students will master the core components of computer science by utilizing algorithmic logic for problem-solving, Python for foundational programming, and data management fundamentals.",
};

async function testReferenceCountLadder() {
  console.log("=== FAMILY 4: REFERENCE COUNT LADDER (0, 1, 3, 15, 30) ===");

  // Find up to 35 real computing books in DB
  const books = await prisma.book.findMany({
    where: {
      chunks: { some: {} },
      title: {
        contains: "computer",
        mode: "insensitive",
      },
    },
    take: 35,
    include: { authors: true },
  });

  console.log(`Retrieved ${books.length} real computing books from DB`);

  const ladderCounts = [0, 1, 3, 15, 30];
  const ladderResults = [];

  for (const n of ladderCounts) {
    const subset = books.slice(0, n);
    const toolText = n > 0 ? formatCatalogBooks(subset) : "";
    const toolTexts = toolText ? [toolText] : [];

    // Scenario A: Model cited all N books (faithful transcription)
    {
      const initialLines = subset.map((b) => {
        const authors = (b.authors || []).map((a) => a.name).join(", ") || b.publisher || "Author";
        const year = b.publishYear || 2022;
        const url = (b.sourceUrls || [])[0] || "";
        return `${authors}. ${year}. ${b.title}. ${b.publisher || ""}. ${url}.`;
      });
      const chunk = { keys: ["suggested_additional_references"] };
      const mockResult = { suggested_additional_references: initialLines.join("\n") };

      const repairSummary = await repairReferencesFromCatalog(
        chunk,
        mockResult,
        toolTexts,
        [], // no uncovered
        null, // planTopics null
        SUBJECT_IT101
      );
      const shippedLines = (mockResult.suggested_additional_references || "").split("\n").filter((l) => l.trim().length > 10);

      ladderResults.push({
        poolSize: n,
        scenario: "model_transcribed_all",
        initialCount: initialLines.length,
        shippedCount: shippedLines.length,
        repairSummary,
        cappedAt15: shippedLines.length <= 15,
      });
      console.log(`Pool=${n} | Scenario: model_transcribed_all | In: ${initialLines.length} -> Out: ${shippedLines.length} (repairSummary: ${JSON.stringify(repairSummary)})`);
    }

    // Scenario B: Model output was empty/hallucinated (0 grounded), relying purely on repair restoration
    {
      const initialLines = ["Fabricated Author (2025). Nonexistent Computing Textbook. Fake Press."];
      const chunk = { keys: ["suggested_additional_references"] };
      const mockResult = { suggested_additional_references: initialLines.join("\n") };

      const repairSummary = await repairReferencesFromCatalog(
        chunk,
        mockResult,
        toolTexts,
        [], // no uncovered
        null, // planTopics null
        SUBJECT_IT101
      );
      const shippedLines = (mockResult.suggested_additional_references || "").split("\n").filter((l) => l.trim().length > 10);

      ladderResults.push({
        poolSize: n,
        scenario: "model_empty_or_hallucinated_restore_only",
        initialCount: 0,
        shippedCount: shippedLines.length,
        repairSummary,
        cappedAt15: shippedLines.length <= 15,
      });
      console.log(`Pool=${n} | Scenario: restore_only | In: 0 grounded -> Out: ${shippedLines.length} (repairSummary: ${JSON.stringify(repairSummary)})`);
    }
  }

  return ladderResults;
}

async function testTopicCoverageShape() {
  console.log("\n=== MATRIX #15: TOPIC COVERAGE SHAPE (10 topics, books exist for only 3) ===");

  // 10 anchored topics for IT 101, but 7 are obscure/specialized topics where no Koha book chunks exist
  const tenTopics = [
    // 3 well-supported topics
    "Python Programming Basics",
    "Computer Hardware Architecture",
    "Relational Database Systems and SQL",
    // 7 topics with intentionally zero Koha books in DB
    "Quantum Annealing in Superconducting Qubits",
    "Neuromorphic Memristor Crossbar Array Optimization",
    "DNA Strand Displacement Computing Logic",
    "Topological Braiding of Non-Abelian Anyons in Computing",
    "Atmospheric Muon Tomography for Data Centers",
    "Post-Quantum Lattice-Based Cryptographic Hardware Synthesis",
    "Zero-Knowledge Snarks on Resource-Constrained Microcontrollers",
  ];

  // Pick 3 real books that cover the first 3 topics
  const book1Match = await searchChunks(tenTopics[0], { limit: 1 });
  const book2Match = await searchChunks(tenTopics[1], { limit: 1 });
  const book3Match = await searchChunks(tenTopics[2], { limit: 1 });

  const bookIds = [book1Match[0]?.bookId, book2Match[0]?.bookId, book3Match[0]?.bookId].filter(Boolean);
  const realBooks = await prisma.book.findMany({
    where: { id: { in: bookIds } },
    include: { authors: true },
  });

  console.log(`Found ${realBooks.length} books for the 3 supported topics:`);
  realBooks.forEach((b) => console.log(`  - ${b.title}`));

  const toolTexts = [formatCatalogBooks(realBooks)];

  // The model cited the 3 books
  const citationLines = realBooks.map((b) => {
    const authors = (b.authors || []).map((a) => a.name).join(", ") || b.publisher || "Author";
    const year = b.publishYear || 2022;
    const url = (b.sourceUrls || [])[0] || "";
    return `${authors}. ${year}. ${b.title}. ${b.publisher || ""}. ${url}.`;
  });

  const chunk = { keys: ["suggested_additional_references"] };
  const mockResult = { suggested_additional_references: citationLines.join("\n") };

  // 1. Verify coverage
  let uncoveredTopicsCaptured = [];
  const feedback = await verifyReferencesCoverage(chunk, mockResult, {
    seedTopics: tenTopics,
    toolTexts,
    final: false,
    onUncoveredTopics: (topics) => {
      uncoveredTopicsCaptured = topics;
    },
  });

  console.log(`\nVerifier flagged ${uncoveredTopicsCaptured.length} uncovered topics:`);
  uncoveredTopicsCaptured.forEach((t) => console.log(`  - ${t}`));

  // 2. Run repair
  console.log("\nRunning repairReferencesFromCatalog with the 7 uncovered topics...");
  const mockResultForRepair = { suggested_additional_references: citationLines.join("\n") };
  const repairSummary = await repairReferencesFromCatalog(
    chunk,
    mockResultForRepair,
    toolTexts,
    uncoveredTopicsCaptured,
    tenTopics,
    SUBJECT_IT101
  );

  const repairedLines = (mockResultForRepair.suggested_additional_references || "").split("\n").filter((l) => l.trim().length > 10);
  console.log(`Repair Summary:`, repairSummary);
  console.log(`Shipped lines count: ${repairedLines.length}`);
  console.log("Shipped lines:\n ", repairedLines.join("\n  "));

  // Check if repair fabricated any books for the 7 uncovered topics
  const didFabricate = repairedLines.some((l) =>
    tenTopics.slice(3).some((t) => l.toLowerCase().includes(t.toLowerCase().slice(0, 20)))
  );
  console.log(`Did repair fabricate citations for the 7 uncovered topics? ${didFabricate ? "YES (BUG!)" : "NO (Honest: only real content-matched books restored)"}`);

  return {
    tenTopics,
    uncoveredTopicsCount: uncoveredTopicsCaptured.length,
    uncoveredTopicsCaptured,
    feedbackSnippet: feedback.slice(0, 300),
    repairSummary,
    shippedLinesCount: repairedLines.length,
    shippedLines: repairedLines,
    didFabricate,
  };
}

async function main() {
  const ladderResults = await testReferenceCountLadder();
  const topicCoverageResults = await testTopicCoverageShape();

  const report = {
    ladderResults,
    topicCoverageResults,
  };

  fs.writeFileSync("/tmp/qa3-agent-b/family4-results.json", JSON.stringify(report, null, 2));
  console.log("\nFamily 4 completed. Wrote /tmp/qa3-agent-b/family4-results.json");
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Family 4 failed:", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
