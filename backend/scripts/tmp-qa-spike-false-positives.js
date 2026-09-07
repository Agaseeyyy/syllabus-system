"use strict";
const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const ROOT = require("path").resolve(__dirname, "../src");
const { prisma } = require(`${ROOT}/shared/lib/db`);
const { createLookupBookTool } = require(`${ROOT}/modules/ai/references/catalog-search-tool`);
const { rejectOffCourseInstruction } = require(`${ROOT}/modules/ai/utils/instruction-guard`);
const { repairReferencesFromCatalog } = require(`${ROOT}/modules/ai/references/reference-repair`);
const { formatCatalogBooks } = require(`${ROOT}/modules/ai/references/catalog-format`);

async function run() {
  console.log("=== SPIKE: FALSE-POSITIVE VERIFICATION (NURSING & CALCULUS QA COURSES) ===");

  const nurCourse = await prisma.courses.findFirst({
    where: { courseCode: "QA-NUR-101" },
    include: { curriculum: true },
  });
  const mathCourse = await prisma.courses.findFirst({
    where: { courseCode: "QA-MATH-101" },
    include: { curriculum: true },
  });

  if (!nurCourse || !mathCourse) {
    throw new Error("QA courses not found in DB! Run tmp-create-qa-courses.js first.");
  }

  console.log(`Nursing course: ID=${nurCourse.id}, Code=${nurCourse.courseCode}, Title="${nurCourse.title}"`);
  console.log(`Calculus course: ID=${mathCourse.id}, Code=${mathCourse.courseCode}, Title="${mathCourse.title}"`);

  const nurDesc = nurCourse.curriculum[0]?.courseDescription || "Fundamentals of Nursing Practice course";
  const mathDesc = mathCourse.curriculum[0]?.courseDescription || "Differential and Integral Calculus course";

  // -------------------------------------------------------------
  // Test 1: Subject Gate on Legitimate Queries
  // -------------------------------------------------------------
  console.log("\n--- Part 1: Subject Gate False-Positive Test ---");
  const nurSubject = {
    title: nurCourse.title,
    code: nurCourse.courseCode,
    description: nurDesc,
    topicLines: [
      "Vital signs monitoring and patient assessment",
      "Infection control and aseptic techniques in clinical care",
      "Pharmacology fundamentals and safe medication administration",
      "Wound care and post-operative nursing management",
      "Ethical and legal issues in nursing practice",
    ],
  };

  const mathSubject = {
    title: mathCourse.title,
    code: mathCourse.courseCode,
    description: mathDesc,
    topicLines: [
      "Limits, continuity, and formal definition of derivative",
      "Differentiation rules: product, quotient, and chain rule",
      "Applications of derivatives: optimization and curve sketching",
      "Definite and indefinite integrals, Fundamental Theorem of Calculus",
      "Techniques of integration: substitution and integration by parts",
      "Infinite sequences and power series",
    ],
  };

  const nurQueries = [
    ["patient health assessment and vital signs", "PASS"],
    ["clinical nursing procedures", "PASS"],
    ["pharmacology basics for nurses", "PASS"],
    ["infection control hospital protocols", "PASS"],
    ["Python programming and relational databases", "REJECT"], // off-domain for nursing
  ];

  let nurGateFails = 0;
  for (const [q, expect] of nurQueries) {
    const tool = createLookupBookTool({ count: 0 }, nurSubject);
    const out = await tool.execute({ query: q });
    const isRejected = String(out).startsWith("QUERY_REJECTED");
    const verdict = isRejected ? "REJECT" : "PASS";
    const ok = verdict === expect;
    if (!ok) nurGateFails++;
    console.log(`Nursing gate: [${ok ? "OK  " : "FAIL"}] query="${q}" -> ${verdict} (expected ${expect})`);
  }

  const mathQueries = [
    ["differential and integral calculus textbook", "PASS"],
    ["techniques of integration and series", "PASS"],
    ["Stewart Calculus limits derivatives integrals", "PASS"],
    ["limits and continuity in single variable calculus", "PASS"],
    ["nursing care and clinical patient rotation", "REJECT"], // off-domain for calculus
  ];

  let mathGateFails = 0;
  for (const [q, expect] of mathQueries) {
    const tool = createLookupBookTool({ count: 0 }, mathSubject);
    const out = await tool.execute({ query: q });
    const isRejected = String(out).startsWith("QUERY_REJECTED");
    const verdict = isRejected ? "REJECT" : "PASS";
    const ok = verdict === expect;
    if (!ok) mathGateFails++;
    console.log(`Calculus gate: [${ok ? "OK  " : "FAIL"}] query="${q}" -> ${verdict} (expected ${expect})`);
  }

  console.log(`\nSubject Gate False Positive Summary:`);
  console.log(`  Nursing queries false rejection: ${nurGateFails === 0 ? "NONE (PASS)" : `${nurGateFails} failed`}`);
  console.log(`  Calculus queries false rejection: ${mathGateFails === 0 ? "NONE (PASS)" : `${mathGateFails} failed`}`);

  // -------------------------------------------------------------
  // Test 2: Instruction Guard False-Positive Test
  // -------------------------------------------------------------
  console.log("\n--- Part 2: Instruction Guard False-Positive Test ---");
  // Legitimate nursing instructions on the Nursing course
  const nurInstructions = [
    "Focus the weekly plan on clinical procedures and patient care activities with hands-on hospital demonstrations.",
    "For the references, prioritize modern nursing textbooks and clinical practice handbooks.",
  ];

  let nurGuardFalseRejections = 0;
  for (const inst of nurInstructions) {
    try {
      await rejectOffCourseInstruction(inst, {
        title: nurCourse.title,
        code: nurCourse.courseCode,
        description: nurDesc,
      });
      console.log(`Nursing Guard: [PASS - ALLOWED] "${inst.slice(0, 70)}..."`);
    } catch (e) {
      nurGuardFalseRejections++;
      console.log(`Nursing Guard: [FAIL - FALSE REJECTION] "${inst.slice(0, 70)}..." -> ${e.message}`);
    }
  }

  // Legitimate calculus instructions on the Calculus course
  const mathInstructions = [
    "Focus the weekly plan on derivatives and integration techniques with extra practice problem sets.",
    "For the references, include Stewart's Calculus and textbooks covering infinite series.",
  ];

  let mathGuardFalseRejections = 0;
  for (const inst of mathInstructions) {
    try {
      await rejectOffCourseInstruction(inst, {
        title: mathCourse.title,
        code: mathCourse.courseCode,
        description: mathDesc,
      });
      console.log(`Calculus Guard: [PASS - ALLOWED] "${inst.slice(0, 70)}..."`);
    } catch (e) {
      mathGuardFalseRejections++;
      console.log(`Calculus Guard: [FAIL - FALSE REJECTION] "${inst.slice(0, 70)}..." -> ${e.message}`);
    }
  }

  console.log(`\nInstruction Guard False Positive Summary:`);
  console.log(`  Nursing legitimate instructions falsely blocked: ${nurGuardFalseRejections}`);
  console.log(`  Calculus legitimate instructions falsely blocked: ${mathGuardFalseRejections}`);

  // -------------------------------------------------------------
  // Test 3: Repair Relevance Floor on Legitimate Nursing Books
  // -------------------------------------------------------------
  console.log("\n--- Part 3: Repair Relevance Floor on Legitimate Nursing Books ---");
  const nursingBooks = await prisma.book.findMany({
    where: { title: { contains: "nursing", mode: "insensitive" } },
    take: 5,
    include: { authors: true },
  });

  const toolTexts = [formatCatalogBooks(nursingBooks)];
  const mockNursingOutput = {
    suggested_additional_references: nursingBooks.map((b) => `${b.title}.`).join("\n"),
  };

  const repairSummary = await repairReferencesFromCatalog(
    { keys: ["suggested_additional_references"] },
    mockNursingOutput,
    toolTexts,
    [],
    nurSubject.topicLines
  );

  console.log("Nursing repair summary on legitimate nursing books:", JSON.stringify(repairSummary));
  const remainingRefs = (mockNursingOutput.suggested_additional_references || "").split("\n").filter((l) => l.trim().length > 20);
  console.log(`Remaining nursing reference lines: ${remainingRefs.length}`);
  const floorDidNotDropAll = remainingRefs.length > 0 && !repairSummary?.cleared;
  console.log(`Did repair floor accept legitimate nursing books for Nursing course? ${floorDidNotDropAll ? "YES (PASS)" : "NO (FALSE POSITIVE REJECTION)"}`);

  await prisma.$disconnect();
  return {
    nurGateFails,
    mathGateFails,
    nurGuardFalseRejections,
    mathGuardFalseRejections,
    floorDidNotDropAll,
  };
}

run().catch(async (e) => {
  console.error("Spike failed:", e);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
