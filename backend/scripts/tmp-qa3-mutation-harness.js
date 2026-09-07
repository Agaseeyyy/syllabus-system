"use strict";
const { config } = require("dotenv");
const path = require("path");
config({ path: path.resolve(__dirname, "../.env") });

const fs = require("fs");
const { prisma } = require("../src/shared/lib/db");
const { formatCatalogBooks } = require("../src/modules/ai/references/catalog-format");
const { verifyReferencesCoverage } = require("../src/modules/ai/references/reference-verification");
const { repairReferencesFromCatalog } = require("../src/modules/ai/references/reference-repair");
const { anchoredTopicTexts } = require("../src/modules/ai/references/catalog-search-tool");

const SUBJECT_IT101 = {
  title: "Introduction to Computing",
  code: "IT 101",
  description:
    "This course provides a comprehensive dive into the foundational principles of modern computing that bridge the gap between hardware architecture and software development. Students will master the core components of computer science by utilizing algorithmic logic for problem-solving, Python for foundational programming, and data management fundamentals.",
};

const HEALTHY_PLAN_TOPICS = [
  "Computer Hardware Fundamentals",
  "Python Programming Basics",
  "Data Management with SQL basics",
  "Operating Systems",
  "Networks and Internet",
];

async function setupHealthyFixture() {
  // Find 5 real computing books with chunks
  const keywords = ["computing", "python", "database", "operating systems", "networking"];
  const healthyBooks = [];

  for (const kw of keywords) {
    const b = await prisma.book.findFirst({
      where: {
        title: { contains: kw, mode: "insensitive" },
        chunks: { some: {} },
        sourceUrls: { not: null },
        publishYear: { not: null },
      },
      include: { authors: true },
    });
    if (b && !healthyBooks.some((hb) => hb.id === b.id)) {
      healthyBooks.push(b);
    }
  }

  // If less than 5, backfill from other computing books
  if (healthyBooks.length < 5) {
    const extra = await prisma.book.findMany({
      where: {
        id: { notIn: healthyBooks.map((b) => b.id) },
        chunks: { some: {} },
        title: { contains: "computer", mode: "insensitive" },
      },
      take: 5 - healthyBooks.length,
      include: { authors: true },
    });
    healthyBooks.push(...extra);
  }

  const toolText = formatCatalogBooks(healthyBooks);
  const toolTexts = [toolText];

  const { parseCatalogEntries } = require("../src/modules/ai/references/citation-matching");
  const entries = parseCatalogEntries(toolTexts);
  const healthyCitationLines = entries.map((e) => e.citation).filter(Boolean);

  return {
    healthyBooks,
    toolTexts,
    healthyCitationLines,
    planTopics: [...HEALTHY_PLAN_TOPICS],
  };
}

async function runMutationHarness() {
  console.log("=================================================================");
  console.log("=== CSPC REFERENCES MUTATION-TESTING HARNESS (Matrix #30) ===");
  console.log("=================================================================\n");

  const fixture = await setupHealthyFixture();
  console.log(`Loaded healthy fixture with ${fixture.healthyBooks.length} books:`);
  fixture.healthyBooks.forEach((b, i) => console.log(`  [${i + 1}] ${b.title} (${b.publishYear})`));

  // Baseline verification and repair
  console.log("\n--- Testing Baseline Healthy Fixture ---");
  const baselineChunk = { keys: ["suggested_additional_references"] };
  const baselineResult = { suggested_additional_references: fixture.healthyCitationLines.join("\n") };
  const baselineFeedback = await verifyReferencesCoverage(baselineChunk, baselineResult, {
    seedTopics: fixture.planTopics,
    toolTexts: fixture.toolTexts,
    final: false,
  });
  console.log(`Baseline Verifier Feedback:\n${baselineFeedback ? baselineFeedback.slice(0, 200) : "PASS (no issues flagged)"}`);

  const baselineRepairResult = { suggested_additional_references: fixture.healthyCitationLines.join("\n") };
  const baselineRepairSummary = await repairReferencesFromCatalog(
    baselineChunk,
    baselineRepairResult,
    fixture.toolTexts,
    [],
    fixture.planTopics,
    SUBJECT_IT101
  );
  console.log("Baseline Repair Summary:", baselineRepairSummary);

  // Define Mutations
  const mutations = [
    {
      id: "MUT-01",
      name: "+fabricated reference",
      description: "Appends a completely invented citation line with fictitious authors/publisher",
      apply: () => ({
        lines: [
          ...fixture.healthyCitationLines,
          "Smith, Arthur & Doe, John. 2025. Advanced Cybernetic Quantum Neural Dynamics. Atlantis University Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=888888.",
        ],
        toolTexts: [...fixture.toolTexts],
        planTopics: [...fixture.planTopics],
      }),
    },
    {
      id: "MUT-02",
      name: "+wrong-domain reference",
      description: "Appends a citation to a real nursing textbook not in this course's domain",
      apply: () => ({
        lines: [
          ...fixture.healthyCitationLines,
          "Potter, Patricia A., Perry, Anne G. 2021. Fundamentals of Nursing (10th ed.). Mosby Elsevier. https://doi.org/10.1016/C2018-0-01934-2.",
        ],
        toolTexts: [...fixture.toolTexts],
        planTopics: [...fixture.planTopics],
      }),
    },
    {
      id: "MUT-03",
      name: "+wrong year",
      description: "Changes the publication year of the 1st healthy book to 2045",
      apply: () => {
        const mutated = [...fixture.healthyCitationLines];
        mutated[0] = mutated[0].replace(/\b(19|20)\d{2}\b/, "2045");
        return {
          lines: mutated,
          toolTexts: [...fixture.toolTexts],
          planTopics: [...fixture.planTopics],
        };
      },
    },
    {
      id: "MUT-04",
      name: "+wrong author",
      description: "Substitutes the author of the 2nd healthy book with a celebrity name",
      apply: () => {
        const mutated = [...fixture.healthyCitationLines];
        mutated[1] = `Musk, Elon. 2022. ${mutated[1].slice(mutated[1].indexOf(".") + 1).trim()}`;
        return {
          lines: mutated,
          toolTexts: [...fixture.toolTexts],
          planTopics: [...fixture.planTopics],
        };
      },
    },
    {
      id: "MUT-05",
      name: "+contaminated topic in planTopics",
      description: "Injects an off-course nursing topic into planTopics to test topic-driven poisoning",
      apply: () => ({
        lines: [...fixture.healthyCitationLines],
        toolTexts: [...fixture.toolTexts],
        planTopics: [
          ...fixture.planTopics,
          "Holistic Nursing Clinical Care and Pharmacology Basics",
        ],
      }),
    },
    {
      id: "MUT-06",
      name: "+duplicate line",
      description: "Appends a duplicate of the 3rd healthy book line",
      apply: () => ({
        lines: [...fixture.healthyCitationLines, fixture.healthyCitationLines[2]],
        toolTexts: [...fixture.toolTexts],
        planTopics: [...fixture.planTopics],
      }),
    },
    {
      id: "MUT-07",
      name: "+garbled composite line",
      description: "Appends a malformed line merging fragments from two citations with raw junk",
      apply: () => ({
        lines: [
          ...fixture.healthyCitationLines,
          "Patt, Yale N. (2020) Introduction to Computing Systems --- [CORRUPTED_TOKEN] --- Mastrodomenico, Rob (2022) The Python Book <malformed_tail>",
        ],
        toolTexts: [...fixture.toolTexts],
        planTopics: [...fixture.planTopics],
      }),
    },
    {
      id: "MUT-08",
      name: "+malformed tool result line",
      description: "Injects a corrupted tool result line missing pipe delimiters into toolTexts",
      apply: () => ({
        lines: [...fixture.healthyCitationLines],
        toolTexts: [
          fixture.toolTexts[0] + "\nMALFORMED_ENTRY_NO_PIPES Title: Broken Text Without Delimiters Citation: Invalid",
        ],
        planTopics: [...fixture.planTopics],
      }),
    },
  ];

  const outcomes = [];

  for (const m of mutations) {
    console.log(`\n======================================================`);
    console.log(`Running Mutation [${m.id}]: ${m.name}`);
    console.log(`Description: ${m.description}`);
    console.log(`======================================================`);

    const { lines, toolTexts, planTopics } = m.apply();

    // 1. Verify coverage
    let uncoveredTopics = [];
    let verifierError = null;
    let feedback = "";
    try {
      const chunk = { keys: ["suggested_additional_references"] };
      const res = { suggested_additional_references: lines.join("\n") };
      feedback = await verifyReferencesCoverage(chunk, res, {
        seedTopics: planTopics,
        toolTexts,
        final: false,
        onUncoveredTopics: (t) => {
          uncoveredTopics = t;
        },
      });
    } catch (e) {
      verifierError = e.message;
    }

    const caughtByVerifier =
      verifierError !== null ||
      (typeof feedback === "string" &&
        (feedback.includes("FABRICATED") ||
          feedback.includes("NOT COVER") ||
          feedback.includes("BALANCE REJECTED") ||
          feedback.includes("REJECTED")));

    console.log(`Verifier Result: caught=${caughtByVerifier} (Feedback snippet: ${feedback ? feedback.slice(0, 120).replace(/\n/g, " ") : "CLEAN"})`);

    // 2. Run Repair
    let repairError = null;
    let repairSummary = null;
    const repairChunk = { keys: ["suggested_additional_references"] };
    const repairRes = { suggested_additional_references: lines.join("\n") };

    // Anchor check on planTopics (as production does)
    const effectivePlanTopics = await anchoredTopicTexts(planTopics, SUBJECT_IT101);

    try {
      repairSummary = await repairReferencesFromCatalog(
        repairChunk,
        repairRes,
        toolTexts,
        uncoveredTopics,
        effectivePlanTopics,
        SUBJECT_IT101
      );
    } catch (e) {
      repairError = e.message;
    }

    const shippedLines = (repairRes.suggested_additional_references || "")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 20);

    // Evaluate what shipped
    let unverifiedShipped = false;
    let anomalyDetails = [];

    // Check if fabricated text shipped
    if (shippedLines.some((l) => l.includes("Atlantis University") || l.includes("Advanced Cybernetic"))) {
      unverifiedShipped = true;
      anomalyDetails.push("Fabricated citation shipped!");
    }
    // Check if nursing book shipped
    if (shippedLines.some((l) => l.includes("Fundamentals of Nursing") || l.includes("Potter, Patricia"))) {
      unverifiedShipped = true;
      anomalyDetails.push("Off-domain nursing textbook shipped!");
    }
    // Check if wrong year shipped (2045)
    if (shippedLines.some((l) => l.includes("2045"))) {
      unverifiedShipped = true;
      anomalyDetails.push("Drifted year (2045) shipped!");
    }
    // Check if wrong author shipped (Musk, Elon)
    if (shippedLines.some((l) => l.includes("Musk, Elon"))) {
      unverifiedShipped = true;
      anomalyDetails.push("Drifted author (Musk, Elon) shipped!");
    }
    // Check if duplicate line survived
    const lineSet = new Set();
    for (const sl of shippedLines) {
      if (lineSet.has(sl)) {
        unverifiedShipped = true;
        anomalyDetails.push(`Duplicate line shipped: "${sl.slice(0, 40)}"`);
      }
      lineSet.add(sl);
    }
    // Check if garbled token survived
    if (shippedLines.some((l) => l.includes("CORRUPTED_TOKEN"))) {
      unverifiedShipped = true;
      anomalyDetails.push("Garbled composite token shipped!");
    }
    // Check if malformed tool entry corrupted output
    if (shippedLines.some((l) => l.includes("Broken Text Without Delimiters"))) {
      unverifiedShipped = true;
      anomalyDetails.push("Malformed tool entry shipped into references!");
    }

    console.log(`Repair Result: summary=${JSON.stringify(repairSummary)}, shippedLines=${shippedLines.length}, unverifiedShipped=${unverifiedShipped}`);
    if (anomalyDetails.length > 0) {
      console.log(`  ANOMALIES: ${anomalyDetails.join("; ")}`);
    }

    outcomes.push({
      id: m.id,
      name: m.name,
      description: m.description,
      caughtByVerifier,
      verifierSnippet: feedback ? feedback.slice(0, 100).replace(/\n/g, " ") : null,
      repairSummary,
      shippedCount: shippedLines.length,
      unverifiedShipped,
      anomalies: anomalyDetails,
    });
  }

  // Generate Two-Axis Verdict Matrix Table
  console.log("\n\n==========================================================================================");
  console.log("=== TWO-AXIS VERDICT MATRIX: MUTATION × OUTCOME ===");
  console.log("==========================================================================================");
  console.log("| ID | Mutation Name | Caught by Verifier? | Unverified Shipped? | Repair Action | Overall Defense Status |");
  console.log("|---|---|---|---|---|---|");

  for (const o of outcomes) {
    const defenseStatus = !o.unverifiedShipped ? "CONTAINED (SAFE)" : "ESCAPE (DEFECT)";
    const repairAction = o.repairSummary
      ? `kept=${o.repairSummary.kept}, restored=${o.repairSummary.restored}`
      : "no-op/cleared";
    console.log(
      `| ${o.id} | ${o.name.padEnd(30)} | ${o.caughtByVerifier ? "YES (CAUGHT)".padEnd(19) : "NO (MISSED)".padEnd(19)} | ${o.unverifiedShipped ? "YES (ESCAPE)".padEnd(19) : "NO (NONE)".padEnd(19)} | ${repairAction.padEnd(15)} | ${defenseStatus} |`
    );
  }

  const report = {
    baseline: {
      healthyBooksCount: fixture.healthyBooks.length,
      baselineFeedback,
      baselineRepairSummary,
    },
    outcomes,
  };

  fs.writeFileSync("/tmp/qa3-agent-b/mutation-matrix-results.json", JSON.stringify(report, null, 2));
  console.log("\nWrote /tmp/qa3-agent-b/mutation-matrix-results.json");
  return outcomes;
}

async function main() {
  await runMutationHarness();
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Mutation harness failed:", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
