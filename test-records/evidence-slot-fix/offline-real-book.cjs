"use strict";
// §76 — READ-ONLY offline real-book reproduction.
// 1. Build the REAL evidence array for cmu1poagp0c6lf18kcsys135p from the DB with
//    the production helpers, run the REAL selectExcerptRecords, and assert that
//    the selected second record is the catalog_description window holding the
//    MARC 520 summary.
// 2. Run the REAL production single-case judge (generateOnce +
//    evaluateTopicEvidence, one case per call, termGate:false, scope:"week")
//    3x on that selected record and on the selected title, plus controls.
// No DB write, no proposal, no draft change. The API key is read from an
// existing local artifact and is never printed or written to an artifact.
const fs = require("node:fs");
const path = require("node:path");

const REPO = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const BACKEND = path.join(REPO, "backend");
const OUT = process.env.OUT_DIR || "/tmp/opencode/evidence-slot-fix";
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

const pg = require(path.join(REPO, "node_modules/pg"));
const { classifyProvenance } = require(path.join(BACKEND, "src/modules/book-lookup/utils/evidence-provenance.js"));
const { selectExcerptRecords } = require(path.join(BACKEND, "src/modules/ai/references/topic-citation-planner.js"));
const { evaluateTopicEvidence } = require(path.join(BACKEND, "src/modules/ai/references/evaluate-topic-evidence.js"));
const { generateOnce } = require(path.join(BACKEND, "src/modules/ai/llm/llm-call.js"));

const BOOK_ID = "cmu1poagp0c6lf18kcsys135p";
const SUMMARY = "Case Studies in Needs Assessment offers insights about the practice of needs assessment in dynamic, real-world organizations and communities.";
const collapse = s => String(s ?? "").replace(/\s+/g, " ").trim();

async function buildSelected() {
  const url = fs.readFileSync("/tmp/opencode/rerun-determinism/.dburl", "utf8").trim();
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  // Guard: this is the intended prod clone, read-only session.
  const db = (await client.query("select current_database() as db")).rows[0].db;
  if (db !== "syllabus_catalog_prod_clone_20261103") throw new Error(`wrong database: ${db}`);
  const book = (await client.query('select id,title,subtitle,description,"sourceUrls",isbn10,isbn13,"rawData" from book where id=$1', [BOOK_ID])).rows[0];
  const chunks = (await client.query('select id,content,"sourceUrl","pageIdentity" from book_chunk where "bookId"=$1 order by "chunkIndex"', [BOOK_ID])).rows;
  await client.end();

  const phrase = CFG.context.topic;
  const evidence = [];
  evidence.push({ evidenceId: `t_${book.id}`, basis: "catalog_title", text: collapse([book.title, book.subtitle].filter(Boolean).join(": ")) });
  const toc = Array.isArray(book.rawData?.tableOfContents) ? book.rawData.tableOfContents : [];
  for (const { entry, index } of toc.map((entry, index) => ({ entry, index })).slice(0, 12)) {
    const text = collapse(entry);
    if (text.length >= 6) evidence.push({ evidenceId: `c_${book.id}_${index}`, basis: "catalog_contents", text });
  }
  const description = String(book.description ?? "").trim();
  const W = 1600;
  const starts = Array.from({ length: Math.ceil(description.length / W) }, (_, i) => i * W).slice(0, 2);
  for (const start of starts) evidence.push({ evidenceId: `d_${book.id}_${start}`, basis: "catalog_description", text: collapse(description.slice(start, start + W)) });
  for (const chunk of chunks) {
    const provenance = classifyProvenance({ content: chunk.content, sourceUrl: chunk.sourceUrl ?? null, pageIdentity: chunk.pageIdentity ?? null },
      { isbn10: book.isbn10, isbn13: book.isbn13, sourceUrls: book.sourceUrls ?? [], description });
    if (!["unidentified", "identified_page"].includes(provenance.status)) {
      evidence.push({ evidenceId: `p_${chunk.id}`, basis: provenance.status, text: collapse(String(chunk.content).slice(0, W)) });
    }
  }
  const units = [CFG.context.headingContext, ...phrase.split("; ").slice(1)];
  const item = { component: { phrase }, topic: { text: CFG.context.headingContext, subtopicPhrases: units } };
  const selected = selectExcerptRecords({ evidence }, 2, item, true);
  // Exactly what decide() sends as bookContext: title + subtitle + description.
  const bookContext = [book.title, book.subtitle, book.description].filter(Boolean).join("\n").slice(0, 4000);
  return { db, evidence, selected, phrase, units, bookContext };
}

let rawCapture = null;
const callModel = async options => {
  const out = await generateOnce(options);
  if (out && Array.isArray(out.decisions)) rawCapture = out;
  return out;
};

function makeCase(evidence, basis, bookContext) {
  return { id: 0, topic: CFG.context.topic, evidence: collapse(evidence), evidenceBasis: basis,
    parentTopic: CFG.context.parentTopic, headingContext: CFG.context.headingContext,
    rowContext: CFG.context.rowContext, courseContext: CFG.context.courseContext, bookContext: collapse(bookContext) };
}

async function judgeOne(evidence, basis, bookContext) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    rawCapture = null;
    try {
      const res = await evaluateTopicEvidence([makeCase(evidence, basis, bookContext)], callModel, { termGate: false, scope: "week" });
      const result = res[0] || {};
      const raw = (rawCapture?.decisions || [])[0] || null;
      return { verdict: result.verdict ?? null, reasonCode: result.reason ?? null,
        coverageRelation: result.coverageRelation ?? raw?.coverageRelation ?? null,
        sameInstructionalMeaning: result.sameInstructionalMeaning ?? raw?.sameInstructionalMeaning ?? null,
        substantiveCoverage: result.substantiveCoverage ?? raw?.substantiveCoverage ?? null,
        quote: result.quote ?? null, modelReason: raw?.reason ?? result.explanation ?? null,
        rawVerdict: raw?.verdict ?? null, explanation: result.explanation ?? null };
    } catch (error) {
      lastErr = String(error?.message ?? error).slice(0, 220);
      await new Promise(resolve => setTimeout(resolve, 800 * (attempt + 1)));
    }
  }
  return { verdict: "unavailable", error: lastErr };
}

async function run3(name, evidence, basis, bookContext) {
  const runs = [];
  for (let i = 1; i <= 3; i++) runs.push(await judgeOne(evidence, basis, bookContext));
  const supported = runs.filter(run => run.verdict === "supported").length;
  const verdicts = runs.map(run => `${run.verdict}/${run.coverageRelation || "-"}`);
  console.log(`${name.padEnd(28)} supported ${supported}/3  ${verdicts.join("  ")}`);
  return { name, evidenceBasis: basis, evidence: collapse(evidence).slice(0, 600), supported, verdicts, runs };
}

(async () => {
  const built = await buildSelected();
  const selectedTexts = built.selected.map(record => record.text);
  const second = built.selected[1];
  const proof = {
    generatedAt: new Date().toISOString(),
    head: require("node:child_process").execSync("git -C '" + REPO + "' rev-parse HEAD").toString().trim(),
    database: built.db,
    bookId: BOOK_ID,
    subtopicPhrases: built.units,
    evidence: built.evidence.map(record => ({ id: record.evidenceId, basis: record.basis, length: record.text.length,
      hasSummary: collapse(record.text).includes(SUMMARY), text: record.text.slice(0, 300) })),
    selected: built.selected.map(record => ({ id: record.evidenceId, basis: record.basis, hasSummary: collapse(record.text).includes(SUMMARY), text: record.text.slice(0, 600) })),
    selectedSecondIsDescription520: second?.basis === "catalog_description" && collapse(second.text).includes(SUMMARY),
  };
  console.log("DB:", proof.database, "HEAD:", proof.head);
  console.log("SELECTED:", built.selected.map(r => `${r.evidenceId}[${r.basis}]`).join(" , "));
  console.log("selected 2nd has 520 summary:", proof.selectedSecondIsDescription520);
  if (!proof.selectedSecondIsDescription520) throw new Error("selection fix did not pick the 520 summary record");

  proof.judge = {};
  proof.judge.selectedTitle = await run3("title (selected slot 1)", built.selected[0].text, "catalog_title", built.bookContext);
  proof.judge.selectedSummary = await run3("520 summary (selected slot 2)", second.text, "catalog_description", built.bookContext);
  // Controls on the exact same production single-case path.
  proof.judge.controls = [];
  proof.judge.controls.push(await run3("control: unrelated", "Introduction to Quantum Field Theory: Advanced Particle Physics", "catalog_title", "Introduction to Quantum Field Theory"));
  proof.judge.controls.push(await run3("control: Evaluating research", "Evaluating research: methodology for people who need to read research", "catalog_title", "Evaluating research: methodology for people who need to read research"));
  proof.judge.controls.push(await run3("control: genuine partial", "Critical appraisal of research quality and relevance: evaluating published computing studies", "catalog_title", "Research Methods in Computing: A Guide to Critical Appraisal"));

  fs.writeFileSync(path.join(OUT, "offline-real-book.json"), JSON.stringify(proof, null, 2));
  console.log("WROTE", path.join(OUT, "offline-real-book.json"));
})().catch(error => { console.error("OFFLINE REPRO FAILED:", error); process.exitCode = 1; });
