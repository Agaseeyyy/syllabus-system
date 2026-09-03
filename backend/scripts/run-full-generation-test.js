/**
 * Full-syllabus generation test using the provider config stored in the DB
 * (aiConfig "default" row), same template the app resolves (status: "active").
 *
 * Usage: node scripts/run-full-generation-test.js [courseKey]
 *   courseKey: it101 (default) | it317 | it3111
 *
 * Read-only except aiConfig -> process.env hot-sync (same as admin flow).
 * Logs live chunk progress + per-chunk timing, verifies all keys at the end.
 */
"use strict";

const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const fs = require("fs");
const path = require("path");

const { prisma } = require("../src/shared/lib/db");

const COURSE_CODES = {
  it101: { id: "cmri7ftdq00050gseut4lcur8", title: "Introduction to Computing", yearLevel: 1 },
  it317: { id: "cms5349pu0000v5sen2abern6", title: "System Integration and Architecture", yearLevel: 3 },
  it3111: { id: "cms534giq0004v5sebctqbkui", title: "Information Assurance and Security 1", yearLevel: 3 },
};

const PO_DEFAULT = [
  { id: "PO1", text: "Understand best practices and standards and their applications." },
  { id: "PO2", text: "Analyze complex problems, and identify and define the computing requirements appropriate to its solution." },
  { id: "PO6", text: "Apply knowledge through the use of current techniques, skills, tools and practices necessary for the IT profession." },
];

const DESC = {
  it101:
    "This course provides a comprehensive dive into the foundational principles of modern computing that bridge the gap between hardware architecture and software development. Students will master the core components of computer science by utilizing algorithmic logic for problem-solving, Python for foundational programming, and data management fundamentals.",
  it317:
    "This course covers enterprise system integration, architecture patterns, service-oriented architecture, middleware, integration technologies, and the design of scalable interconnected systems for organizational digital transformation.",
  it3111:
    "This course covers information assurance and security principles, risk management, cryptography, network security, security policies, and incident response for modern organizations.",
};

function ts() {
  return new Date().toISOString().slice(11, 19);
}

async function main() {
  const key = (process.argv[2] || "it101").toLowerCase();
  const courseMeta = COURSE_CODES[key];
  if (!courseMeta) {
    console.error(`Unknown course key: ${key}. Use one of: ${Object.keys(COURSE_CODES).join(", ")}`);
    process.exit(1);
  }

  // --- Sync DB provider config into env (same mechanism as admin update flow).
  const cfgRow = await prisma.aiConfig.findUnique({ where: { id: "default" } });
  if (cfgRow) {
    if (cfgRow.model) process.env.LLM_MODEL = cfgRow.model;
    if (cfgRow.baseUrl) process.env.CUSTOM_BASE_URL = cfgRow.baseUrl;
    if (cfgRow.apiKey) process.env.LLM_API_KEY = cfgRow.apiKey;
    if (cfgRow.provider) process.env.LLM_PROVIDER = cfgRow.provider;
    console.log(`[${ts()}] provider from DB: model=${cfgRow.model} baseUrl=${cfgRow.baseUrl} provider=${cfgRow.provider} apiKey=${cfgRow.apiKey ? cfgRow.apiKey.slice(0, 4) + "****" + cfgRow.apiKey.slice(-4) : "none"}`);
  } else {
    console.log(`[${ts()}] no aiConfig row in DB; using .env provider`);
  }

  // Lazy-require so the env sync above lands before any model construction.
  const aiService = require("../src/modules/ai/ai.service");

  console.log(`[${ts()}] starting FULL generation for ${courseMeta.title} (${key})`);

  const jobStartedAt = Date.now();
  let lastProgress = null;

  const result = await aiService.generateSyllabusSuggestion({
    courseId: courseMeta.id,
    mode: "full",
    courseDescription: DESC[key],
    yearLevel: courseMeta.yearLevel,
    selectedPO: PO_DEFAULT,
    withBookLookup: true,
    onProgress: (p) => {
      lastProgress = p;
      console.log(`[${ts()}] progress: ${JSON.stringify(p)}`);
    },
  });
  const elapsedS = ((Date.now() - jobStartedAt) / 1000).toFixed(1);

  // --- Verify result shape and key coverage.
  const template = await prisma.template.findFirst({
    where: { status: "active" },
    select: { structure: true },
  });
  const structure = template?.structure || {};
  const expectedVars = (structure.variables || []).map((v) => v.name);
  const expectedLoops = (structure.loops || []).map((l) => l.name);

  const suggestion = result?.suggestion || {};
  const missingVars = expectedVars.filter((k) => suggestion[k] === undefined);
  const missingLoops = expectedLoops.filter((k) => suggestion[k] === undefined);

  const summary = {
    elapsedS: Number(elapsedS),
    mode: result?.mode,
    provider: { model: cfgRow?.model, baseUrl: cfgRow?.baseUrl },
    expectedVars,
    expectedLoops,
    missingVars,
    missingLoops,
    keyCount: Object.keys(suggestion).length,
    progress: lastProgress,
  };

  const outDir = process.env.JCODE_SCRATCH_DIR || path.join(__dirname, "../../.jcode-scratch");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `full-gen-test-${Date.now()}.json`);
  fs.writeFileSync(outFile, JSON.stringify({ summary, suggestion }, null, 2));

  console.log(`\n[${ts()}] === RESULT ===`);
  console.log(`elapsed: ${elapsedS}s`);
  console.log(`keys present: ${summary.keyCount} (vars missing: ${missingVars.length ? missingVars.join(", ") : "none"}; loops missing: ${missingLoops.length ? missingLoops.join(", ") : "none"})`);
  console.log(`full result written to: ${outFile}`);

  await prisma.$disconnect();
  if (missingVars.length > 0 || missingLoops.length > 0) process.exit(2);
}

main().catch((err) => {
  console.error(`[${ts()}] FAILED: ${err?.message || err}`);
  if (err?.stack) console.error(err.stack.split("\n").slice(0, 6).join("\n"));
  process.exit(1);
});
