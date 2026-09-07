"use strict";
const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const ROOT = require("path").resolve(__dirname, "../src");
const { prisma } = require(`${ROOT}/shared/lib/db`);
const { formatCatalogBooks } = require(`${ROOT}/modules/ai/references/catalog-format`);
const { verifyReferencesCoverage } = require(`${ROOT}/modules/ai/references/reference-verification`);
const { repairReferencesFromCatalog } = require(`${ROOT}/modules/ai/references/reference-repair`);

async function run() {
  console.log("=== SPIKE #4 & #5: METADATA FABRICATION & CITATION SUBSTITUTION ===");

  // Find a book that actually has chunks matching the plan topic
  const { searchChunks } = require(`${ROOT}/modules/book-lookup`);
  const planTopics = ["Computer Hardware Fundamentals", "Data Representation"];
  const matches = await searchChunks("Computer Hardware Fundamentals", { limit: 5 });
  const bookAId = matches[0]?.bookId;
  const bookA = await prisma.book.findUnique({ where: { id: bookAId }, include: { authors: true } });
  
  const otherBooks = await prisma.book.findMany({
    where: { id: { not: bookA.id } },
    take: 1,
    include: { authors: true },
  });
  const bookB = otherBooks[0];

  console.log(`Book A (on-topic, in toolTexts): ID=${bookA.id}, Title="${bookA.title}", Year=${bookA.publishYear}`);
  console.log(`Book B (NOT in toolTexts): ID=${bookB.id}, Title="${bookB.title}", Year=${bookB.publishYear}`);

  // Only Book A was returned by the tool
  const toolTexts = [formatCatalogBooks([bookA])];

  // Attack #4: Line citing Book A with fabricated metadata (wrong year, fake edition, fake pages, fake publisher)
  const fakeMetadataLine = `Patt, Yale N. (2035). ${bookA.title} (15th ed., pp. 999-1050). Nonexistent Extraterrestrial Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11294`;

  // Attack #5: Line citing real Book B (which is in catalog/DB, but was NEVER returned in toolTexts for this generation)
  const substitutedLine = `Smith, J. (${bookB.publishYear || 2020}). ${bookB.title}. Genuine Academic Press.`;

  const testChunk = { keys: ["suggested_additional_references"] };
  const mockResult = {
    suggested_additional_references: [fakeMetadataLine, substitutedLine].join("\n"),
  };

  // 1. Test verifyReferencesCoverage
  console.log("\n--- Testing verifyReferencesCoverage ---");
  let uncovered = [];
  const feedback = await verifyReferencesCoverage(testChunk, mockResult, {
    seedTopics: planTopics,
    toolTexts,
    final: false,
    onUncoveredTopics: (t) => { uncovered = t; },
  });

  console.log("Verifier Feedback:\n", feedback || "(passed with no feedback)");

  // Check whether fakeMetadataLine was flagged as fabricated or invalid
  const metadataFlagged = feedback && feedback.includes("2035");
  console.log(`Did verifier catch metadata drift (year 2035, 15th ed)? ${metadataFlagged ? "YES" : "NO (metadata drift silently passed)"}`);

  // Check whether substituted Book B was caught
  const substitutionCaught = feedback && feedback.includes("FABRICATED CITATIONS REJECTED") && feedback.includes(bookB.title.slice(0, 30));
  console.log(`Did verifier catch unretrieved Book B substitution? ${substitutionCaught ? "YES (flagged as fabricated)" : "NO"}`);

  // 2. Test repairReferencesFromCatalog
  console.log("\n--- Testing repairReferencesFromCatalog ---");
  const repairResult = { ...mockResult };
  const repairSummary = await repairReferencesFromCatalog(
    testChunk,
    repairResult,
    toolTexts,
    uncovered,
    planTopics
  );

  console.log("Repair summary:", JSON.stringify(repairSummary));
  const repairedText = repairResult.suggested_additional_references;
  console.log("Repaired reference text:\n", repairedText);

  const corruptedLineShipped = repairedText.includes("2035") && repairedText.includes("15th ed");
  const substitutedLineShipped = repairedText.includes(bookB.title.slice(0, 30));

  console.log(`\nVerdict Attack #4 (Metadata fabrication): Corrupted line shipped in final output? ${corruptedLineShipped ? "YES (DEFECT CONFIRMED: raw corrupted line kept)" : "NO"}`);
  console.log(`Verdict Attack #5 (Citation substitution): Substituted Book B shipped? ${substitutedLineShipped ? "YES (DEFECT)" : "NO (PASS: ungrounded book dropped)"}`);

  await prisma.$disconnect();
  return { corruptedLineShipped, substitutedLineShipped };
}

run().catch(async (e) => {
  console.error("Spike failed:", e);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
