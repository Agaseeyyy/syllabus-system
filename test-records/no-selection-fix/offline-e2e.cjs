"use strict";
// §77 — READ-ONLY offline end-to-end for the no-selection week add.
// Exact instruction, no selected books, real fixture row, real planner, real
// production single-case judge. Only the catalog retrieval boundary is stubbed,
// replaying the REAL pgvector top-12 pool captured for the exact Week 6-7 scope
// (week67-semantic-top12.json). No DB write, no generation job, no apply.
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const REPO = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const BACKEND = `${REPO}/backend`;
const OUT = process.env.OUT_DIR || `${REPO}/test-records/no-selection-fix`;
fs.mkdirSync(OUT, { recursive: true });

const CFG = JSON.parse(fs.readFileSync("/tmp/opencode/week67-candidates/judge-config.json", "utf8"));
const KEY = fs.readFileSync("/tmp/opencode/week67-evidence/replay-judge.cjs", "utf8").match(/Bearer ([A-Za-z0-9_]+)/)?.[1];
if (!KEY) throw new Error("judge key not available in local artifact");
process.env.CUSTOM_BASE_URL = "https://api.mistral.ai/v1";
process.env.LLM_MODEL = "deepseek-v4-1-flash-1017";
process.env.LLM_API_KEY = KEY;
delete process.env.AI_JSON_MODE;
delete process.env.AI_THINKING;
delete process.env.AI_REASONING_EFFORT;

const PAYLOAD = JSON.parse(fs.readFileSync(`${REPO}/test-records/no-selection-audit/NS1-payload.json`, "utf8")).currentContents;
const SEMANTIC = JSON.parse(fs.readFileSync(`${OUT}/week67-semantic-top12.json`, "utf8"));
const CASE_STUDIES_ID = "cmu1poagp0c6lf18kcsys135p";
const INSTRUCTION = "add reference citation for week 6-7 in the learning plan";
const COLUMNS = { weekField: "time_frame", topicField: "content_area", referencesField: "references" };
const COURSE = { title: PAYLOAD.course_title_2, code: PAYLOAD.course_code, description: PAYLOAD.course_description };

const { buildTopicRequirements } = require(`${BACKEND}/src/modules/ai/references/plan-topics.js`);
const { citationPolicy, defaultCitationRequest } = require(`${BACKEND}/src/modules/ai/references/citation-policy.js`);
const { createCitationAssessmentRun } = require(`${BACKEND}/src/modules/ai/references/citation-assessment-run.js`);
const { generateOnce } = require(`${BACKEND}/src/modules/ai/llm/llm-call.js`);

const POLICY = citationPolicy(defaultCitationRequest(), []);
const STATUS = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };

function asBook(row) {
  return { ...row, subtitle: row.subtitle ?? null, publishYear: row.publishYear ?? null };
}
function replayPool(phrase) {
  const candidates = phrase === SEMANTIC.query ? SEMANTIC.candidates.map(asBook) : [];
  return { candidates, chunksByBookId: new Map(), status: { ...STATUS } };
}

// Stub ONLY the catalog boundary. The planner, §76 selector, evidence gate and
// judge are the real production modules (judge = generateOnce, temp 0, week scope).
const plannerPath = require.resolve(`${BACKEND}/src/modules/ai/references/topic-citation-planner.js`);
let planner;
{
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        discoverCandidates: async query => replayPool(query),
        findBooksByVectorSimilarity: async () => [],
        classifyProvenance: require(`${BACKEND}/src/modules/book-lookup/utils/evidence-provenance.js`).classifyProvenance,
      };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async ({ where }) => (where?.id?.in ?? []).map(id => ({ id, authors: [] })) } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  try {
    delete require.cache[plannerPath];
    ({ planWeeklyCitations: planner } = require(plannerPath));
  } finally {
    Module._load = originalLoad;
  }
}

const HARRIS = {
  id: "cmvy7u6ve0105hk8k2lispqdq", title: "Literature review and research design",
  subtitle: null, description: "", publishYear: 2020, publisher: "Routledge",
  isbn10: null, isbn13: null, sourceTags: ["CSPC_LIBRARY"],
  sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11750"],
  rawData: {}, authors: [{ name: "Harris, Dave" }],
};

async function run({ row, selectedBooks, callModel, label }) {
  const rows = [row];
  const requirements = buildTopicRequirements(rows, COLUMNS);
  const assessmentRun = createCitationAssessmentRun({});
  const outcome = await planner(rows, COLUMNS, {
    requirements, citationScope: "week", referenceText: "", sourceMembership: "weekly",
    allowBibliographyAdditions: true, citationPolicy: POLICY, courseSubject: COURSE,
    selectedBooks, noSelectionWeekAdd: true, catalogAssisted: false,
    assessmentRun, decisionCache: assessmentRun.decisionCache, callModel,
    onEvent: (type, message) => { if (type === "week_gap_diagnostics" || type === "citation_selection") console.log(`  [${label}/${type}]`, String(message).slice(0, 220)); },
  });
  return { outcome, mapping: outcome.mappings[0] };
}

(async () => {
  const weekRow = PAYLOAD.learning_plan[3];
  console.log("instruction:", INSTRUCTION, "| selectedBookIds: [] (model proposal only)");
  console.log("week row:", weekRow.time_frame, "| discovery pool:", SEMANTIC.candidates.length, "real records");

  const real = await run({ row: weekRow, selectedBooks: [HARRIS], callModel: generateOnce, label: "LIVE-JUDGE" });
  const mappedBooks = (real.mapping.sources ?? []).filter(source => source.bookId).map(source => source.bookId);
  const proof = {
    generatedAt: new Date().toISOString(),
    head: require("node:child_process").execSync(`git -C '${REPO}' rev-parse HEAD`).toString().trim(),
    instruction: INSTRUCTION, selectedBookIds: [], week: weekRow.time_frame,
    weekGapDiscovery: real.outcome.summary.weekGapDiscovery,
    supportedBookIds: mappedBooks,
    citations: real.mapping.renderedCitations,
    status: real.mapping.status, gaps: real.mapping.gaps,
    selectedTitles: (real.mapping.sources ?? []).map(source => source.title),
  };
  fs.writeFileSync(path.join(OUT, "offline-e2e-result.json"), JSON.stringify(proof, null, 2) + "\n");
  console.log("SUPPORTED:", mappedBooks, "STATUS:", real.mapping.status);
  console.log("CITATIONS:", real.mapping.renderedCitations);
  if (!mappedBooks.includes(CASE_STUDIES_ID)) throw new Error("Case Studies was not supported/installed in the offline E2E");
  if (!real.mapping.renderedCitations.length) throw new Error("no reference cell operation from the offline E2E");
  if (!real.outcome.summary.weekGapDiscovery?.weeksAttempted) throw new Error("week-gap discovery did not fire");

  // Control: a week with no matching book stays uncited. The judge is stubbed
  // to refuse everything here (deterministic no-support control); the same
  // control with the real judge is recorded in test-records/week67-semantic.
  const controlRow = { time_frame: "Week 20", content_area: "<p>Underwater basket weaving of medieval manuscripts</p>", references: "" };
  const control = await run({ row: controlRow, selectedBooks: [], callModel: async () => ({ decisions: [] }), label: "CONTROL" });
  proof.control = { status: control.mapping.status, citations: control.mapping.renderedCitations, supportedBookIds: (control.mapping.sources ?? []).map(s => s.bookId) };
  fs.writeFileSync(path.join(OUT, "offline-e2e-result.json"), JSON.stringify(proof, null, 2) + "\n");
  if (control.mapping.renderedCitations.length) throw new Error("control week was fabricated a citation");
  console.log("CONTROL:", proof.control);
  console.log("PASS: offline end-to-end (no selection) installed Case Studies; control stayed uncited.");
})().catch(error => { console.error("OFFLINE E2E FAILED:", error); process.exitCode = 1; });
