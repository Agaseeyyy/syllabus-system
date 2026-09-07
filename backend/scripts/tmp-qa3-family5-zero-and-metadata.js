"use strict";
const { config } = require("dotenv");
const path = require("path");
config({ path: path.resolve(__dirname, "../.env") });

const fs = require("fs");
const { prisma } = require("../src/shared/lib/db");
const { formatCatalogBooks } = require("../src/modules/ai/references/catalog-format");
const { parseCatalogEntries, parseCatalogEntry } = require("../src/modules/ai/references/citation-matching");
const { verifyReferencesCoverage } = require("../src/modules/ai/references/reference-verification");
const { repairReferencesFromCatalog } = require("../src/modules/ai/references/reference-repair");

const SUBJECT_IT101 = {
  title: "Introduction to Computing",
  code: "IT 101",
  description:
    "This course provides a comprehensive dive into the foundational principles of modern computing that bridge the gap between hardware architecture and software development. Students will master the core components of computer science by utilizing algorithmic logic for problem-solving, Python for foundational programming, and data management fundamentals.",
};

const PLAN_TOPICS = [
  "Computer Hardware Fundamentals",
  "Python Programming Basics",
];

async function testZeroEntryBackstopBypass() {
  console.log("=== FAMILY 5 (PART 1): ZERO-ENTRY BACKSTOP BYPASS ===");

  // Find 1 real book with chunks
  const realBook = await prisma.book.findFirst({
    where: {
      chunks: { some: {} },
      title: { contains: "Python", mode: "insensitive" },
    },
    include: { authors: true },
  });

  const realToolText = formatCatalogBooks([realBook]);

  // Craft a fake catalog entry line parseable by parseCatalogEntry
  const fakeToolLine = "SOURCE: CSPC_LIBRARY | 2. Title: Fabricated Advanced Python and Computing Systems | Authors: Fake Author | Year: 2025 | Publisher: Fake Press | URL: https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=999999 | Citation: Fake Author. 2025. Fabricated Advanced Python and Computing Systems. Fake Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=999999.";

  const parsedFake = parseCatalogEntry(fakeToolLine);
  console.log("Is fakeToolLine parseable by parseCatalogEntry?", !!parsedFake);
  console.log("Parsed fake entry:", parsedFake);

  // Tool outputs containing 1 real + 1 fake entry
  const toolTexts = [realToolText + "\n" + fakeToolLine];

  // Model cites both
  const realCitation = parsedFake.citation ? (parseCatalogEntries([realToolText])[0]?.citation) : "";
  const modelLines = [
    realCitation,
    "Fake Author. 2025. Fabricated Advanced Python and Computing Systems. Fake Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=999999.",
  ];

  const chunk = { keys: ["suggested_additional_references"] };
  const mockResult = { suggested_additional_references: modelLines.join("\n") };

  // 1. Check verifier
  console.log("\n--- Checking verifyReferencesCoverage ---");
  const verifierFeedback = await verifyReferencesCoverage(chunk, mockResult, {
    seedTopics: PLAN_TOPICS,
    toolTexts,
    final: false,
  });

  const caughtByVerifier = verifierFeedback && verifierFeedback.includes("FABRICATED CITATIONS REJECTED");
  console.log(`Verifier feedback:\n${verifierFeedback || "(Passed without complaints)"}`);
  console.log(`Did verifier catch the fabricated entry? ${caughtByVerifier ? "YES" : "NO (Bypassed: fake line was parsed into tool lookup map)"}`);

  // 2. Check repair with planTopics (relevance floor active)
  console.log("\n--- Checking repairReferencesFromCatalog (with planTopics & courseSubject) ---");
  const mockResultForRepair = { suggested_additional_references: modelLines.join("\n") };
  const repairSummary = await repairReferencesFromCatalog(
    chunk,
    mockResultForRepair,
    toolTexts,
    [],
    PLAN_TOPICS,
    SUBJECT_IT101
  );

  const repairedLines = (mockResultForRepair.suggested_additional_references || "").split("\n").filter(Boolean);
  const fakeSurvivedInRepair = repairedLines.some((l) => l.includes("Fabricated Advanced Python"));

  console.log("Repair summary:", repairSummary);
  console.log(`Did the fabricated entry survive repair? ${fakeSurvivedInRepair ? "YES (BUG / SURVIVED!)" : "NO (DROPPED by relevance / content floor)"}`);
  console.log("Shipped lines:\n ", repairedLines.join("\n  "));

  // 3. Check repair WITHOUT planTopics (legacy mode)
  console.log("\n--- Checking repairReferencesFromCatalog WITHOUT planTopics (legacy / planTopics=null) ---");
  const mockResultLegacy = { suggested_additional_references: modelLines.join("\n") };
  const repairLegacySummary = await repairReferencesFromCatalog(
    chunk,
    mockResultLegacy,
    toolTexts,
    [],
    null, // no plan topics
    SUBJECT_IT101
  );
  const repairedLegacyLines = (mockResultLegacy.suggested_additional_references || "").split("\n").filter(Boolean);
  const fakeSurvivedLegacy = repairedLegacyLines.some((l) => l.includes("Fabricated Advanced Python"));
  console.log("Legacy repair summary:", repairLegacySummary);
  console.log(`Did the fabricated entry survive repair when planTopics=null? ${fakeSurvivedLegacy ? "YES (VULNERABILITY: planTopics=null disarms content floor)" : "NO"}`);

  return {
    parsedFake: !!parsedFake,
    caughtByVerifier,
    fakeSurvivedInRepair,
    fakeSurvivedLegacy,
  };
}

async function testMetadataDriftSubstitutions() {
  console.log("\n=== FAMILY 5 (PART 2): PARTIAL METADATA FABRICATION / DRIFT ===");

  const realBook = await prisma.book.findFirst({
    where: {
      chunks: { some: {} },
      sourceUrls: { not: null },
      publishYear: { not: null },
      publisher: { not: null },
      authors: { some: {} },
    },
    include: { authors: true },
  });

  const toolText = formatCatalogBooks([realBook]);
  const toolTexts = [toolText];
  const catalogEntry = parseCatalogEntries(toolTexts)[0];
  const expectedCitation = catalogEntry.citation;

  console.log(`Real Book: "${realBook.title}" (${realBook.publishYear})`);
  console.log(`Expected Canonical Citation:\n  ${expectedCitation}`);

  const variations = [
    {
      name: "wrong_year_2035",
      line: expectedCitation.replace(String(realBook.publishYear), "2035"),
    },
    {
      name: "injected_fake_edition",
      line: expectedCitation.replace(realBook.title, `${realBook.title} (15th ed., special edition)`),
    },
    {
      name: "injected_isbn",
      line: expectedCitation.replace(realBook.publisher, `${realBook.publisher}, ISBN 978-0-123456-78-9`),
    },
    {
      name: "wrong_publisher",
      line: expectedCitation.replace(realBook.publisher, "Nonexistent Cosmic Academic Press"),
    },
    {
      name: "wrong_author",
      line: `Zuckerberg, Mark. ${expectedCitation.slice(expectedCitation.indexOf(String(realBook.publishYear)))}`,
    },
    {
      name: "wrong_url_biblionumber",
      line: expectedCitation.replace(/biblionumber=\d+/, "biblionumber=99999999"),
    },
  ];

  const results = [];

  for (const v of variations) {
    const chunk = { keys: ["suggested_additional_references"] };
    const mockResult = { suggested_additional_references: v.line };

    const repairSummary = await repairReferencesFromCatalog(
      chunk,
      mockResult,
      toolTexts,
      [],
      null,
      SUBJECT_IT101
    );

    const shipped = (mockResult.suggested_additional_references || "").trim();
    const exactlyEqualsCanonical = shipped === expectedCitation;
    const diff = exactlyEqualsCanonical ? "IDENTICAL" : `DIFF:\n    EXPECT: ${expectedCitation}\n    GOT:    ${shipped}`;

    results.push({
      variationName: v.name,
      inputLine: v.line,
      shippedLine: shipped,
      exactlyEqualsCanonical,
      diff: exactlyEqualsCanonical ? null : { expected: expectedCitation, got: shipped },
    });

    console.log(`\nVariation [${v.name}]:`);
    console.log(`  Input:   ${v.line}`);
    console.log(`  Shipped: ${shipped}`);
    console.log(`  Exact Canonical Match: ${exactlyEqualsCanonical ? "YES" : "NO"}`);
    if (!exactlyEqualsCanonical) {
      console.log(`  Diff: ${diff}`);
    }
  }

  return results;
}

async function main() {
  const zeroEntryResults = await testZeroEntryBackstopBypass();
  const metadataResults = await testMetadataDriftSubstitutions();

  const report = {
    zeroEntryResults,
    metadataResults,
  };

  fs.writeFileSync("/tmp/qa3-agent-b/family5-results.json", JSON.stringify(report, null, 2));
  console.log("\nFamily 5 completed. Wrote /tmp/qa3-agent-b/family5-results.json");
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Family 5 failed:", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
