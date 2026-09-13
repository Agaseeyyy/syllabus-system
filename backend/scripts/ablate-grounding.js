/**
 * LIVE ABLATION: prove what humanizer + plan alignment actually contribute.
 * Patches modules IN-MEMORY (no code changes) before loading the service.
 *
 * Usage: node scripts/ablate-grounding.js <path> <ablate>
 *   path:   full | section
 *   ablate: none | humanizer | alignment
 * Results: /tmp/ablate-results/<path>-<ablate>.json
 */
"use strict";

const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const fs = require("fs");
const path = require("path");

const TARGET_PATH = process.argv[2] || "full";
const ABLATE = process.argv[3] || "none";

// Disable suggestion cache: every run must be a fresh generation.
const suggestionCache = require("../src/modules/ai/generation/suggestion-cache");
suggestionCache.getCachedFinalSuggestion = () => undefined;

// Keep a pristine copy of the humanizer for post-hoc "what WOULD have changed" metrics.
const humanizerMod = require("../src/modules/ai/references/reference-humanizer");
const realHumanize = humanizerMod.humanizeReferenceEntries;

// Patch BEFORE the service (and generate-chunked's top-level destructures) load.
const alignmentMod = require("../src/modules/ai/references/plan-reference-alignment");
let alignmentCalls = 0;
if (ABLATE === "humanizer") humanizerMod.humanizeReferenceEntries = (t) => String(t ?? "");
if (ABLATE === "alignment") {
  alignmentMod.alignPlanReferencesToCitedBooks = async () => {
    alignmentCalls += 1;
    return null;
  };
}

const aiService = require("../src/modules/ai");
const { prisma } = require("../src/shared/lib/db");

const RESULTS_DIR = "/tmp/ablate-results";
fs.mkdirSync(RESULTS_DIR, { recursive: true });

const COURSE_ID = "cmtn93t6d0004fjse7wqg6w2m"; // IT101
const DESC =
  "This course provides a comprehensive dive into the foundational principles of modern computing that bridge the gap between hardware architecture and software development. Students will master the core components of computer science by utilizing algorithmic logic for problem-solving, Python for foundational programming, and data management fundamentals.";
const PO_DEFAULT = [
  { id: "PO1", text: "Understand best practices and standards and their applications." },
  { id: "PO2", text: "Analyze complex problems, and identify and define the computing requirements appropriate to its solution." },
  { id: "PO6", text: "Apply knowledge through the use of current techniques, skills, tools and practices necessary for the IT profession." },
];

// MARC soup signature: "Last, First M, Last2, First2" — 2+ comma-separated
// personal-name pieces in the author span before the year.
const SOUP_LINE = /^[A-Z][^.]{10,120}?,\s*[A-Z][a-z]+(?:\s[A-Z]\.?)*,\s*[A-Z][a-z]+/;

function refLikeStrings(raw) {
  const out = [];
  for (const [k, v] of Object.entries(raw ?? {})) {
    if (typeof v === "string" && v.length > 40 && (v.includes("biblionumber=") || /refer/i.test(k) || /<h4>References/i.test(v))) {
      out.push([k, v]);
    }
  }
  return out;
}

function analyze(raw) {
  const refs = refLikeStrings(raw);
  let soupLines = 0;
  let totalLines = 0;
  const soupSamples = [];
  for (const [key, text] of refs) {
    for (const line of text.split("\n")) {
      const t = line.trim();
      if (t.length < 25 || /<h[1-6]/i.test(t)) continue;
      totalLines += 1;
      if (SOUP_LINE.test(t)) {
        soupLines += 1;
        if (soupSamples.length < 3) soupSamples.push({ key, line: t.slice(0, 140) });
      }
    }
  }
  // Memory citations in plan rows: non-empty, non-N/A, non-biblionumber cells
  // that share <2 meaningful tokens with any reference-like string.
  const refTokenPool = new Set();
  for (const [, text] of refs) {
    for (const tok of text.toLowerCase().match(/[a-z]{4,}/g) ?? []) refTokenPool.add(tok);
  }
  const planKey = Object.keys(raw ?? {}).find((k) => Array.isArray(raw[k]) && /plan|outline/i.test(k));
  const plan = planKey ? raw[planKey] : [];
  let memoryCells = 0;
  let checkedCells = 0;
  let evidenceRows = 0;
  const memorySamples = [];
  for (const row of plan) {
    if (!row || typeof row !== "object") continue;
    if (row.referenceEvidence != null) evidenceRows += 1;
    const cell = row.references ?? row.resources_materials;
    if (typeof cell !== "string" || !cell.trim() || /^n\/?a$/i.test(cell.trim())) continue;
    checkedCells += 1;
    if (cell.includes("biblionumber=")) continue;
    const toks = (cell.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(
      (t) => !["introduction", "computing", "computer", "fundamentals"].includes(t),
    );
    const shared = toks.filter((t) => refTokenPool.has(t)).length;
    if (shared < 2) {
      memoryCells += 1;
      if (memorySamples.length < 3) memorySamples.push(cell.slice(0, 120));
    }
  }
  return { totalLines, soupLines, soupSamples, soupPct: totalLines ? (soupLines / totalLines).toFixed(3) : "0", planKey, planRows: plan.length, checkedCells, memoryCells, memorySamples, evidenceRows };
}

async function main() {
  // DB-first provider config (admin ai-config row "default"), same as the server.
  await require("../src/modules/admin/ai-config.service").syncEnvFromDb();
  if (process.env.ABLATE_MODEL) process.env.LLM_MODEL = process.env.ABLATE_MODEL; // scratch-only model override
  if (process.env.ABLATE_MAX_TOKENS) {
    // Free relays cap weighted tokens (prompt+output). generateChunkWithRetry
    // spreads options into generateOnce, so replacing the module-export
    // binding covers the chunked path. ai.service.js destructured generateOnce
    // at require time; patching here is AFTER that, so rebind via the module
    // namespace only helps call sites that read it lazily. Accept the
    // section-path calls keeping 16000 (they fail-fast on the relay instead).
    const cap = Number(process.env.ABLATE_MAX_TOKENS);
    const llmCall = require("../src/modules/ai/llm/llm-call");
    const origOnce = llmCall.generateOnce;
    llmCall.generateOnce = (args) =>
      origOnce({ ...args, maxTokens: Math.min(args.maxTokens ?? cap, cap) });
  }
  const cap = { lines: [] };
  const origWarn = console.warn;
  console.warn = (...a) => {
    cap.lines.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
    origWarn(...a);
  };
  const t0 = Date.now();
  const params = {
    courseId: COURSE_ID,
    mode: TARGET_PATH,
    courseDescription: DESC,
    yearLevel: 1,
    selectedPO: PO_DEFAULT,
    withBookLookup: true,
  };
  if (TARGET_PATH === "section") {
    params.mode = "segment";
    params.includeKeys = ["learning_plan_activities", "suggested_additional_references"];
  }
  let raw = null;
  let error = null;
  try {
    const res = await aiService.generateSyllabusSuggestion(params);
    raw = res?.suggestion && res?.mode ? res.suggestion : res;
  } catch (err) {
    error = err.message;
  } finally {
    console.warn = origWarn;
  }

  const record = {
    path: TARGET_PATH,
    ablate: ABLATE,
    ok: !error,
    error,
    durationMs: Date.now() - t0,
    alignmentCallsBlocked: alignmentCalls,
    analysis: raw ? analyze(raw) : null,
    refStrings: raw
      ? refLikeStrings(raw).map(([k, v]) => ({ key: k, text: v.slice(0, 3000) }))
      : [],
    planRowsRaw: (() => {
      const pk = raw ? Object.keys(raw).find((k) => Array.isArray(raw[k]) && /plan/i.test(k)) : null;
      return pk ? raw[pk] : [];
    })(),
    signals: cap.lines.filter((l) => /repaired|aligned|humaniz|grounding|cleared|selection flow|soup|catalog/i.test(l)).slice(-15),
  };
  const file = path.join(RESULTS_DIR, `${TARGET_PATH}-${ABLATE}.json`);
  fs.writeFileSync(file, JSON.stringify(record, null, 2));
  console.log(JSON.stringify({ file, path: record.path, ablate: record.ablate, ok: record.ok, durationMs: record.durationMs, ...record.analysis, alignmentCallsBlocked: record.alignmentCallsBlocked }, null, 2));
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
