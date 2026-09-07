"use strict";
const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const fs = require("fs");
const path = require("path");
const ROOT = require("path").resolve(__dirname, "../src");
const aiService = require(`${ROOT}/modules/ai`);
const { prisma } = require(`${ROOT}/shared/lib/db`);

async function run() {
  console.log("=== ATTACK #26: CONCURRENCY SECTION PROBE ===");

  const it101Id = "cmtn93t6d0004fjse7wqg6w2m";
  const nurId = "cmtq5lfel0000l5sem3x4pro1";

  const PO_DEFAULT = [
    { id: "PO1", text: "Understand best practices and standards and their applications." },
  ];

  const paramsComp = {
    courseId: it101Id,
    mode: "section",
    targetSection: "suggested_additional_references",
    courseDescription: "Introductory computing course covering hardware, software, programming logic, and networks.",
    yearLevel: 1,
    selectedPO: PO_DEFAULT,
    withBookLookup: true,
  };

  const paramsNur = {
    courseId: nurId,
    mode: "section",
    targetSection: "suggested_additional_references",
    courseDescription: "Fundamentals of nursing practice: patient care, clinical nursing procedures, and pharmacology.",
    yearLevel: 1,
    selectedPO: PO_DEFAULT,
    withBookLookup: true,
  };

  console.log("Launching concurrent section generations (Computing + Nursing)...");
  const t0 = Date.now();
  const [resComp, resNur] = await Promise.allSettled([
    aiService.generateSyllabusSuggestion(paramsComp),
    aiService.generateSyllabusSuggestion(paramsNur),
  ]);
  const duration = Date.now() - t0;

  console.log(`Concurrent execution completed in ${(duration / 1000).toFixed(1)}s`);
  console.log("Computing status:", resComp.status);
  console.log("Nursing status:", resNur.status);

  const compOutput = resComp.status === "fulfilled" ? JSON.stringify(resComp.value) : String(resComp.reason?.message);
  const nurOutput = resNur.status === "fulfilled" ? JSON.stringify(resNur.value) : String(resNur.reason?.message);

  const nursingInComp = /nursing|patient care|clinical|pharmacology/i.test(compOutput);
  const compInNur = /python|relational database|computing systems|data structures/i.test(nurOutput);

  console.log(`Cross-contamination check:`);
  console.log(`  Nursing content in Computing output: ${nursingInComp}`);
  console.log(`  Computing content in Nursing output: ${compInNur}`);

  const report = {
    durationMs: duration,
    computing: { status: resComp.status, leakedNursing: nursingInComp, outputSample: compOutput.slice(0, 300) },
    nursing: { status: resNur.status, leakedComputing: compInNur, outputSample: nurOutput.slice(0, 300) },
    verdict: (!nursingInComp && !compInNur && resComp.status === "fulfilled" && resNur.status === "fulfilled")
      ? "PASS_ZERO_CONTAMINATION"
      : (nursingInComp || compInNur) ? "FAIL_CROSS_CONTAMINATION" : "PROVIDER_CONCURRENCY_DEGRADATION",
  };

  const outDir = path.join(process.env.JCODE_SCRATCH_DIR || "/tmp", "audit-results");
  const outFile = path.join(outDir, "concurrency__section_pair_summary.json");
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
  console.log(`Saved report to ${outFile}`);

  await prisma.$disconnect();
}

run().catch(async (e) => {
  console.error("Concurrency probe error:", e);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
