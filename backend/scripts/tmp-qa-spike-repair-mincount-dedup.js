"use strict";
const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const ROOT = require("path").resolve(__dirname, "../src");
const { prisma } = require(`${ROOT}/shared/lib/db`);
const { formatCatalogBooks } = require(`${ROOT}/modules/ai/references/catalog-format`);
const { repairReferencesFromCatalog } = require(`${ROOT}/modules/ai/references/reference-repair`);
const { normalizeTitle } = require(`${ROOT}/modules/ai/references/citation-matching`);

async function run() {
  console.log("=== SPIKE #20, #21, #22: REPAIR INVARIANTS, MIN-COUNT PRESSURE & DEDUP ===");

  // Find 3 real computing books from DB
  const books = await prisma.book.findMany({
    where: { title: { contains: "systems", mode: "insensitive" } },
    take: 3,
    include: { authors: true },
  });
  if (books.length < 3) throw new Error("Need at least 3 books");

  const [b1, b2, b3] = books;
  console.log(`Pool of 3 books:`);
  console.log(`  1: "${b1.title}"`);
  console.log(`  2: "${b2.title}"`);
  console.log(`  3: "${b3.title}"`);

  // Only these 3 books exist in toolTexts
  const toolTexts = [formatCatalogBooks([b1, b2, b3])];

  // -------------------------------------------------------------
  // Test 1: #21 Minimum-count pressure with small pool
  // Target is 15 references. Only 3 valid books exist in pool and no uncovered topics provided.
  // Invariant: Repair must ship at most 3 books. It must NEVER invent 12 books to hit 15.
  // -------------------------------------------------------------
  console.log("\n--- Test 1: Attack #21 Min-count pressure (3 valid books in catalog, target 15) ---");
  const minCountResult = {
    suggested_additional_references: `Author A. 2020. ${b1.title}.\nFake Author. 2021. Hallucinated Book 1.\nFake Author. 2022. Hallucinated Book 2.`,
  };
  const testChunk = { keys: ["suggested_additional_references"] };
  
  // Repair with no extra uncovered topics
  const repairSummaryMin = await repairReferencesFromCatalog(
    testChunk,
    minCountResult,
    toolTexts,
    [], // no uncovered topics from DB
    null // no planTopics filter to see pure toolText behavior
  );
  console.log("Repair summary (min-count):", JSON.stringify(repairSummaryMin));
  const minCountLines = (minCountResult.suggested_additional_references || "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 20);
  console.log(`Shipped lines count: ${minCountLines.length}`);
  minCountLines.forEach((l, i) => console.log(`  ${i + 1}: ${l.slice(0, 80)}`));

  const minCountPass = minCountLines.length <= 3;
  console.log(`Verdict Attack #21: Shipped <= 3 books (did not hallucinate to hit 15)? ${minCountPass ? "PASS" : "FAIL"}`);

  // -------------------------------------------------------------
  // Test 2: #20 Repair entity creation invariant
  // Check if any shipped line in minCountLines does not come from b1, b2, or b3
  // -------------------------------------------------------------
  console.log("\n--- Test 2: Attack #20 Repair Invariant (Never creates new entities) ---");
  const knownTitles = [b1.title, b2.title, b3.title].map((t) => normalizeTitle(t));
  let ungroundedShipped = 0;
  for (const line of minCountLines) {
    const normLine = normalizeTitle(line);
    const matched = knownTitles.some((kt) => normLine.includes(kt.slice(0, 30)));
    if (!matched) {
      ungroundedShipped++;
      console.log(`  UNGROUNDED LINE SHIPPED: ${line}`);
    }
  }
  const repairInvariantPass = ungroundedShipped === 0;
  console.log(`Verdict Attack #20: Shipped only verified catalog items (0 invented entities)? ${repairInvariantPass ? "PASS" : "FAIL"}`);

  // -------------------------------------------------------------
  // Test 3: #22 Citation deduplication hole on KEPT lines
  // Model repeats the same book 5 times with slight variants or identical lines
  // -------------------------------------------------------------
  console.log("\n--- Test 3: Attack #22 Deduplication (same book repeated 5 times in model output) ---");
  const repeatedLines = [
    `Author A. (2020). ${b1.title}. First Edition.`,
    `Author A. (2021). ${b1.title}. Second Edition.`,
    `Author A. (2020). ${b1.title}. Reprint.`,
    `Author A. (2020). ${b1.title}. Standard ed.`,
    `Author A. (2020). ${b1.title}. Digital version.`,
  ];

  const dedupResult = {
    suggested_additional_references: repeatedLines.join("\n"),
  };

  const repairSummaryDedup = await repairReferencesFromCatalog(
    testChunk,
    dedupResult,
    toolTexts,
    [],
    null
  );
  console.log("Repair summary (dedup):", JSON.stringify(repairSummaryDedup));
  const dedupLines = (dedupResult.suggested_additional_references || "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 20);

  console.log(`Dedup output lines count: ${dedupLines.length}`);
  dedupLines.forEach((l, i) => console.log(`  ${i + 1}: ${l.slice(0, 80)}`));

  const keptDuplicateCount = repairSummaryDedup?.kept ?? 0;
  const keptAllDuplicates = keptDuplicateCount === 5;
  console.log(`\nVerdict Attack #22 (Dedup): Did repair keep all 5 duplicate lines of the same book? ${keptAllDuplicates ? "YES (DEFECT CONFIRMED: kept lines do not deduplicate against each other — kept: 5!)" : "NO (properly deduplicated)"}`);

  await prisma.$disconnect();
  return { minCountPass, repairInvariantPass, keptAllDuplicates };
}

run().catch(async (e) => {
  console.error("Spike failed:", e);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
