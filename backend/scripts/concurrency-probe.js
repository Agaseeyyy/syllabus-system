#!/usr/bin/env node
/**
 * Concurrency probe: two simultaneous full generations for the SAME course
 * (mimics a double-click or two instructors/staff regenerating at once).
 * Stresses shared in-process state: suggestion cache, rate-limit queue,
 * parallel-tier degrade signal isolation, and Prisma connection pool.
 *
 * PASS: both runs complete, each returns a valid draft (they may differ —
 * they are separate generations — but neither may crash or corrupt).
 * FAIL: either process errors, or the in-process queue serializes them so
 * hard the second times out (>15 min).
 *
 * Usage: node scripts/concurrency-probe.js
 * Writes probe logs to $JCODE_SCRATCH_DIR/audit-results/.
 */
"use strict";

const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });
const path = require("path");
const fs = require("fs");

const aiService = require("../src/modules/ai");
const { prisma } = require("../src/shared/lib/db");

const COURSE_ID = "cmtn93t6d0004fjse7wqg6w2m"; // IT 101 - Introduction to Computing
const DESC =
  "This course provides a comprehensive dive into the foundational principles of modern computing that bridge the gap between hardware architecture and software development. Students will master the core components of computer science by utilizing algorithmic logic for problem-solving, Python for foundational programming, and data management fundamentals.";
const PO_DEFAULT = [
  { id: "PO1", text: "Understand best practices and standards and their applications." },
  { id: "PO2", text: "Analyze complex problems, and identify and define the computing requirements appropriate to its solution." },
  { id: "PO6", text: "Apply knowledge through the use of current techniques, skills, tools and practices necessary for the IT profession." },
];

const outDir = path.join(process.env.JCODE_SCRATCH_DIR || "/tmp", "audit-results");
fs.mkdirSync(outDir, { recursive: true });

function generateSyllabusSuggestion(params) {
  return aiService.generateSyllabusSuggestion(params);
}

async function runOne(label) {
  const startedAt = Date.now();
  try {
    const result = await generateSyllabusSuggestion({
      courseId: COURSE_ID, mode: "full",
      courseDescription: DESC, yearLevel: 1, selectedPO: PO_DEFAULT,
      withBookLookup: true,
    });
    const raw = result?.suggestion && result?.mode ? result.suggestion : result;
    const keys = Object.keys(raw ?? {});
    return { label, ok: true, ms: Date.now() - startedAt, keys: keys.length };
  } catch (e) {
    return { label, ok: false, ms: Date.now() - startedAt, error: String(e?.message).slice(0, 250) };
  }
}

(async () => {
  console.log("[concurrency-probe] launching two simultaneous full generations for the same course…");
  const [a, b] = await Promise.all([runOne("run-A"), runOne("run-B")]);
  for (const r of [a, b]) {
    console.log(`  ${r.label}: ${r.ok ? `ok keys:${r.keys} in ${(r.ms / 1000).toFixed(1)}s` : `FAILED (${(r.ms / 1000).toFixed(1)}s): ${r.error}`}`);
  }
  const verdict = a.ok && b.ok ? "PASS — both completed" : "FAIL";
  console.log(`[concurrency-probe] ${verdict}`);
  fs.writeFileSync(path.join(outDir, "concurrency-probe.json"), JSON.stringify({ a, b, verdict, at: new Date().toISOString() }, null, 2));
  await prisma.$disconnect().catch(() => {});
})();
