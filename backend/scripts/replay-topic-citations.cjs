"use strict";

// Read-only saved-plan integration replay for the topic-level citation
// contract (plan §6, bounded verification step). Loads a saved draft's
// learning-plan rows from the configured catalog clone, feeds them through
// planWeeklyCitations with a DETERMINISTIC containment proxy for the model
// judgment, and records:
//   - actual component assignments (component -> source, basis, method, quote)
//   - evidence-basis distribution (title / contents / description / page text)
//   - final bibliography membership (already listed vs appended by the planner)
//   - an apply preview: which rows would receive `_referenceMapping`, via the
//     same materializeReferenceMappings block the apply service runs
// NOTHING is persisted: only SELECT queries run, plan rows are deep-cloned
// before the planner mutates them, and no proposal/apply is executed.
//
// The proxy judge is NOT a semantic calibration: it supports a component only
// when every content token of the component appears in the evidence. It stands
// in for the model so the replay exercises the real retrieval, evidence
// classification, selection, rendering, hashing and materialization paths.

require("dotenv").config();

const { prisma } = require("../src/shared/lib/db");
const { learningPlanColumnRoles } = require("../src/modules/templates");
const { planWeeklyCitations } = require("../src/modules/ai/references/topic-citation-planner");
const { topicSnapshotHash } = require("../src/modules/ai/references/plan-topics");
const { citationCellHash } = require("../src/modules/ai/references/topic-citation-bindings");
const { materializeReferenceMappings } = require("../src/modules/syllabus/services/ai-update-apply.service");

const SYLLABUS_ID = process.argv[2] || "cmvs64cr8000xtsseuoqr2nji";
const MAX_ROWS = Number(process.argv[3] || 8);

// Deterministic proxy: supported iff every content token of the component
// (stemmed, function words ignored) appears in the evidence; the quote is the
// first sentence naming one. Anything else is unsupported — the proxy can
// only ever under-credit, never invent.
function containmentProxyJudge() {
  const FUNCTION_WORDS = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "for", "to", "as", "at", "by", "with", "from", "into", "per", "via", "its", "their", "using", "use", "based"]);
  const stem = word => {
    const base = String(word).replace(/'s$/, "");
    const pluralEs = base.match(/(?:s|x|z|ch|sh)es$/);
    const stripped = pluralEs ? base.slice(0, -2) : base.replace(/(?:ing|ed|s)$/, "");
    return stripped.length >= 4 ? stripped : base;
  };
  return async ({ syllabusPrompt, zodSchema }) => {
    const { cases } = JSON.parse(syllabusPrompt);
    const decisions = cases.map(item => {
      const needed = [...new Set(String(item.topic).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(t => t.length >= 3 && !FUNCTION_WORDS.has(t)))];
      const evidenceTokens = new Set(String(item.evidence).toLowerCase().split(/[^\p{L}\p{N}]+/u).map(stem));
      const covered = needed.every(token => evidenceTokens.has(stem(token)));
      if (!covered) return { id: item.id, verdict: "unsupported" };
      const sentence = String(item.evidence).split(/(?<=\.)\s+/).find(part => {
        const partTokens = new Set(part.toLowerCase().split(/[^\p{L}\p{N}]+/u).map(stem));
        return needed.every(token => partTokens.has(stem(token)));
      }) ?? String(item.evidence).slice(0, 200);
      return { id: item.id, verdict: "supported", quote: sentence.slice(0, 200).trim() };
    });
    return zodSchema.parse({ decisions });
  };
}

async function main() {
  const syllabus = await prisma.syllabus.findUnique({ where: { id: SYLLABUS_ID }, include: { template: true } });
  if (!syllabus) throw new Error(`syllabus ${SYLLABUS_ID} not found`);
  const structure = syllabus.template?.structure ?? null;
  const loop = (structure?.loops ?? []).find(l => l?.semantic?.confirmed && l.semantic.role === "learning_plan");
  if (!loop) throw new Error("no confirmed learning_plan loop in the template");
  const columns = learningPlanColumnRoles(loop);
  if (!columns.topicField || !columns.referencesField) throw new Error("plan loop lacks declared topic/references columns");
  const refKey = [...(structure?.variables ?? []), ...(structure?.loops ?? [])]
    .find(e => e?.semantic?.confirmed && e.semantic.role === "references" && typeof syllabus.contents?.[e.name] === "string")?.name ?? null;
  const savedBibliography = String(syllabus.contents?.[refKey] ?? "");
  const savedRows = (syllabus.contents?.[loop.name] ?? [])
    .filter(row => typeof row?.[columns.topicField] === "string" && row[columns.topicField].replace(/<[^>]*>/g, " ").trim().length > 10)
    .slice(0, MAX_ROWS);
  if (!savedRows.length) throw new Error("no populated plan rows to replay");
  const course = syllabus.courses?.[0] ?? null;
  const courseSubject = course ? { title: course.title ?? null, code: course.courseCode ?? null, description: course.description ?? null } : null;

  console.log(`replay target: syllabus ${SYLLABUS_ID} (status ${syllabus.status}), ${savedRows.length} plan row(s), bibliography ${savedBibliography.length} chars, course: ${courseSubject?.title ?? "(none)"}`);

  // Deep-clone: the planner mutates rows in place; the DB is never written.
  const replayRows = structuredClone(savedRows);
  const started = Date.now();
  const result = await planWeeklyCitations(replayRows, columns, {
    referenceText: savedBibliography,
    courseSubject,
    callModel: containmentProxyJudge(),
  });
  if (!result) throw new Error("planner returned null (no instructional rows)");
  console.log(`planner finished in ${((Date.now() - started) / 1000).toFixed(1)}s: ${JSON.stringify(result.summary)}`);

  const bibliographyIds = new Set(savedBibliography.split("\n").map(line => line.match(/biblionumber=(\d+)/)?.[1]).filter(Boolean));
  const perRow = result.mappings.map(mapping => ({
    rowId: mapping.rowId,
    topic: mapping.topicText.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140),
    rowStatus: mapping.status,
    components: mapping.topics.flatMap(topic => topic.components.map(component => {
      const assignment = mapping.assignments.find(edge => edge.componentId === component.id);
      const source = assignment ? mapping.sources.find(s => s.sourceId === assignment.sourceId) : null;
      const gap = mapping.gaps.find(g => g.componentId === component.id);
      return {
        phrase: component.phrase,
        ...(assignment ? {
          source: source.title,
          campus: source.campus,
          basis: assignment.basis,
          method: assignment.method,
          quote: String(assignment.quote ?? "").slice(0, 160),
          inSavedBibliography: source.citationId ? bibliographyIds.has(source.citationId.replace(/^b:/, "")) : false,
        } : { gap: gap ? `${gap.status} (${gap.reason})` : "uncovered" }),
      };
    })),
  }));
  const basisCounts = {};
  for (const mapping of result.mappings) for (const a of mapping.assignments) basisCounts[a.basis] = (basisCounts[a.basis] ?? 0) + 1;

  // Apply preview: the same block the apply service runs, over a candidate
  // contents built from the replayed rows — no persistence.
  // Strip the planner's in-row working key the way proposal changes would;
  // the durable form arrives only through materializeReferenceMappings.
  const candidateContents = {
    [loop.name]: replayRows.map(row => {
      const content = { ...row };
      delete content.referenceMapping;
      return content;
    }),
  };
  // Re-attach mappings the way fresh-generation metadata would carry them.
  const groups = [{ targetSection: loop.name, metadata: { referenceMapping: result.mappings } }];
  materializeReferenceMappings(candidateContents, groups, structure);
  const applyPreview = result.mappings.map(mapping => {
    const row = candidateContents[loop.name].find(r => r._rowId === mapping.rowId);
    return {
      rowId: mapping.rowId,
      wouldMaterialize: Boolean(row?._referenceMapping),
      topicHashMatches: row ? topicSnapshotHash(row[columns.topicField]) === mapping.topicHash : false,
      cellHashMatches: row ? citationCellHash(String(row[columns.referencesField] ?? "")) === mapping.citationCellHash : false,
    };
  });

  const report = {
    replayedAt: new Date().toISOString(),
    syllabusId: SYLLABUS_ID,
    modelStandIn: "deterministic containment proxy (never over-credits)",
    summary: result.summary,
    evidenceBasisCounts: basisCounts,
    rows: perRow,
    bibliography: {
      savedEntries: bibliographyIds.size,
      appendedByPlanner: result.referenceText.split("\n").length - savedBibliography.split("\n").length,
      appended: result.referenceText.split("\n").filter(line => line.trim() && !savedBibliography.includes(line.trim())).slice(0, 5),
    },
    applyPreview,
  };
  const outPath = require("node:path").join(__dirname, "topic-citation-replay-report.json");
  require("node:fs").writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(`report written: ${outPath}`);
  console.log(JSON.stringify(report, null, 1).slice(0, 3000));
}

main()
  .then(() => process.exit(0))
  .catch(error => {
    console.error("REPLAY FAILED:", error.message);
    process.exit(1);
  });
