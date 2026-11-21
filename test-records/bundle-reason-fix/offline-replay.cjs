"use strict";
// §75 — READ-ONLY offline reproduction against the real draft/book in
// syllabus_catalog_prod_clone_20261103. No draft write, no apply, no fake support.
// The stub reproduces the OBSERVED provider verdict (unsupported / related_only
// with a 361-char reason) so both admitted records reach the judge and the
// reason-repair path is exercised verbatim.
process.env.REFERENCE_WEEK_GAP_DISCOVERY = "false";
const fs = require("node:fs");
const pg = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/pg");
const { planWeeklyCitations } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/references/topic-citation-planner.js");
const { evaluateTopicEvidence } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/references/evaluate-topic-evidence.js");

const DRAFT = "cmwpebpk50002llsenicbemes";
const BOOK = "cmu1m3l4n05akf18klfmhrm7n";
const INSTRUCTION = "add reference citation for week 6-7 in the learning plan";
const url = fs.readFileSync("/tmp/opencode/rerun-determinism/.dburl", "utf8").trim();

const base = "The excerpt teaches adjacent research evaluation and sampling but omits the required critical appraisal of scholarly works and the stakeholder needs assessment instrumentation in computing. ";
const LONG_REASON = base.repeat(4).slice(0, 361);

(async () => {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const db = await client.query("SELECT current_database() AS db");
  if (db.rows[0].db !== "syllabus_catalog_prod_clone_20261103") throw new Error(`wrong DB: ${db.rows[0].db}`);
  const draft = await client.query("SELECT contents FROM syllabus WHERE id=$1", [DRAFT]);
  const bookRow = await client.query("SELECT * FROM book WHERE id=$1", [BOOK]);
  await client.end();
  if (!draft.rows[0] || !bookRow.rows[0]) throw new Error("real draft or book missing");

  const row = draft.rows[0].contents.learning_plan.find(r => r.time_frame === "Weeks 6-7");
  const courseSubject = { title: "Methods of Research in Computing", code: "ITA 315",
    description: "This course introduces procedures and techniques on evaluation and assessment of published scholarly works in the field of computing." };
  const b = bookRow.rows[0];
  const book = { id: b.id, title: b.title, subtitle: b.subtitle, description: b.description,
    sourceTags: b.sourceTags, publishYear: b.publishYear, authors: [{ name: "Francis C. Dane" }],
    isbn10: b.isbn10, isbn13: b.isbn13, sourceUrls: b.sourceUrls, rawData: b.rawData };

  const judgeCases = [];
  const callModel = async ({ syllabusPrompt }) => {
    const payload = JSON.parse(syllabusPrompt);
    for (const c of payload.cases ?? []) judgeCases.push({ id: c.id, basis: c.evidenceBasis, evidence: c.evidence });
    return { decisions: (payload.cases ?? []).map(c => ({ id: c.id, verdict: "unsupported",
      sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "related_only", reason: LONG_REASON })) };
  };

  const out = await planWeeklyCitations([row], { topicField: "content_area", referencesField: "references" }, {
    citationScope: "week", selectedBooks: [book], priorityBookIds: [book.id], exclusiveBooks: true,
    referenceText: "", courseSubject, callModel,
  });
  const mapping = out.mappings[0];
  // Verbatim reason-handling proof: same 361-char related_only decision through
  // the real evaluator. The planner's internal decide() takes this exact path.
  const scope = row.content_area.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const reasonResult = await evaluateTopicEvidence([{ topic: scope, evidence: judgeCases[0].evidence, evidenceBasis: "catalog_title" }],
    async () => ({ decisions: [{ id: 0, verdict: "unsupported", sameInstructionalMeaning: false,
      substantiveCoverage: false, coverageRelation: "related_only", reason: LONG_REASON }] }),
    { termGate: false, scope: "week" });
  const proof = {
    originalReason: LONG_REASON, originalReasonLength: LONG_REASON.length,
    evaluated: reasonResult, repairedReasonIsPrefix: LONG_REASON.startsWith(reasonResult[0].explanation ?? ""),
    repairedReasonLength: (reasonResult[0].explanation ?? "").length,
    verdict: reasonResult[0].verdict, reason: reasonResult[0].reason,
    coverageRelation: reasonResult[0].coverageRelation,
    sameInstructionalMeaning: reasonResult[0].sameInstructionalMeaning,
    substantiveCoverage: reasonResult[0].substantiveCoverage,
    isUnavailable: reasonResult[0].verdict === "unavailable",
  };
  fs.writeFileSync(`${__dirname}/reason-handling-proof.json`, JSON.stringify(proof, null, 2));
  fs.writeFileSync(`${__dirname}/offline-after.json`, JSON.stringify({
    draft: DRAFT, book: BOOK, instruction: INSTRUCTION, longReasonLength: LONG_REASON.length,
    judgeCases, judgeCaseCount: judgeCases.length, mapping, proof,
  }, null, 2));
  console.log("INSTRUCTION:", INSTRUCTION);
  console.log("JUDGE CASE COUNT:", judgeCases.length);
  console.log("JUDGE CASES:", JSON.stringify(judgeCases.map(c => ({ basis: c.basis, evidence: c.evidence.slice(0, 90) })), null, 2));
  console.log("MAPPING:", JSON.stringify({ status: mapping.status, sources: mapping.sources.map(s => s.bookId), gaps: mapping.gaps }));
  console.log("SHOULD HAVE BOTH BASES:", JSON.stringify(judgeCases.map(c => c.basis)));
  console.log("REASON PROOF:", JSON.stringify({ verdict: proof.verdict, reason: proof.reason,
    coverageRelation: proof.coverageRelation, repairedReasonLength: proof.repairedReasonLength,
    isUnavailable: proof.isUnavailable }));
})().catch(e => { console.error("REPLAY ERROR", e); process.exitCode = 1; });
