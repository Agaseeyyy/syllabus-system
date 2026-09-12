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
  it101: { id: "cmtn93t6d0004fjse7wqg6w2m", title: "IT 101 - Introduction to Computing", yearLevel: 1 },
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
  const aiService = require("../src/modules/ai");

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
  // Only AI-enabled + unlocked entries are expected from the model — the
  // pipeline's shape guide/Zod schema exclude aiConfig.enabled=false and
  // lockedFields-snapshotted keys by design (filled from template/course data).
  // structure: not null — generation requires a parsed structure, and a
  // structure-less upload (failed extraction) must not silently break tests.
  const template = await prisma.template.findFirst({
    where: { status: "active", structure: { not: null } },
    select: { structure: true, lockedFields: true },
  });
  const structure = template?.structure || {};
  const { editableVariableNames, editableLoops, lockedFieldNames } = require("../src/modules/templates");
  const locked = lockedFieldNames({ lockedFields: template?.lockedFields });
  const expectedVars = editableVariableNames(structure, locked);
  const expectedLoops = editableLoops(structure, locked).map((l) => l.name);
  const skippedVars = (structure.variables || []).map((v) => v.name).filter((k) => !expectedVars.includes(k));

  const suggestion = result?.suggestion || {};
  const missingVars = expectedVars.filter((k) => suggestion[k] === undefined);
  const missingLoops = expectedLoops.filter((k) => suggestion[k] === undefined);

  // Reference grounding: citation count + KOHA share. The KOHA catalog URL
  // (library.cspc.edu.ph/...biblionumber=N) is the authoritative campus signal;
  // title matching is a fallback signal only (imported KOHA titles carry
  // catalog punctuation the model normalizes away).
  const refKeys = expectedVars.filter((k) => /reference|resource/i.test(k));
  const refText = refKeys.map((k) => suggestion[k]).filter((v) => typeof v === "string").join("\n");
  // Output is HTML list items on one line, not newline citations. Split <li>
  // entries into lines so the counters below measure real entries (QA
  // finding: HTML output counted as 1 entry and hid the KOHA floor check).
  const refLines = refText
    .replace(/<li>/gi, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 20);
  let kohaCites = 0;
  let dbCites = 0;
  let unmatchedCites = 0;
  if (refLines.length > 0) {
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
    const KOHA_URL_RE = /library\.cspc\.edu\.ph[^ ]*biblionumber=\d+/;
    const dbBooks = await prisma.book.findMany({
      where: { sourceTags: { array_contains: "CSPC_LIBRARY" } },
      select: { title: true },
    });
    const kohaTitles = dbBooks.map((b) => norm(b.title).slice(0, 40)).filter(Boolean);
    const suppBooks = await prisma.book.findMany({
      where: { sourceTags: { array_contains: "OPEN_ALEX" } },
      select: { title: true },
    });
    const suppTitles = suppBooks.map((b) => norm(b.title).slice(0, 40)).filter(Boolean);
    for (const line of refLines) {
      if (KOHA_URL_RE.test(line)) { kohaCites++; dbCites++; continue; }
      const m = line.match(/(?:19|20)\d{2}\.\s*(.+?)\.\s*$/) || line.match(/([A-Z][A-Za-z0-9: ,'&-]{10,})\./);
      const cited = norm(m?.[1] || "").slice(0, 40);
      if (!cited) continue;
      if (kohaTitles.some((t) => t === cited || t.includes(cited) || cited.includes(t))) { kohaCites++; dbCites++; }
      else if (suppTitles.some((t) => t === cited || t.includes(cited) || cited.includes(t))) { dbCites++; }
      else unmatchedCites++;
    }
  }

  const summary = {
    elapsedS: Number(elapsedS),
    mode: result?.mode,
    provider: { model: cfgRow?.model, baseUrl: cfgRow?.baseUrl },
    expectedVars,
    expectedLoops,
    skippedVars,
    missingVars,
    missingLoops,
    keyCount: Object.keys(suggestion).length,
    referenceGrounding: refLines.length > 0 ? { totalEntries: refLines.length, kohaCites, dbCites, unmatchedCites } : null,
    progress: lastProgress,
  };

  const outDir = process.env.JCODE_SCRATCH_DIR || path.join(__dirname, "../../.jcode-scratch");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `full-gen-test-${Date.now()}.json`);
  fs.writeFileSync(outFile, JSON.stringify({ summary, suggestion }, null, 2));

  console.log(`\n[${ts()}] === RESULT ===`);
  console.log(`elapsed: ${elapsedS}s`);
  console.log(`keys present: ${summary.keyCount} (vars missing: ${missingVars.length ? missingVars.join(", ") : "none"}; loops missing: ${missingLoops.length ? missingLoops.join(", ") : "none"})`);
  console.log(`vars excluded by template (AI-disabled/locked): ${skippedVars.length ? skippedVars.join(", ") : "none"}`);
  if (summary.referenceGrounding) {
    const g = summary.referenceGrounding;
    console.log(`reference grounding: ${g.totalEntries} entries | KOHA(campus): ${g.kohaCites} | in-DB supplementary: ${g.dbCites - g.kohaCites} | not in DB: ${g.unmatchedCites}`);
  }
  console.log(`full result written to: ${outFile}`);

  await prisma.$disconnect();
  if (missingVars.length > 0 || missingLoops.length > 0) process.exit(2);
}

main().catch((err) => {
  console.error(`[${ts()}] FAILED: ${err?.message || err}`);
  if (err?.stack) console.error(err.stack.split("\n").slice(0, 6).join("\n"));
  process.exit(1);
});
