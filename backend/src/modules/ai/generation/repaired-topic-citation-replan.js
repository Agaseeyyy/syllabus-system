"use strict";

// Citation planning runs before the §150 blank-cell repair. A generated row
// whose topic cell was blank never reached `buildTopicRequirements`, so after
// the repair fills that cell the row has content but no server-owned citation
// metadata. This module re-runs the real planner for exactly those repaired
// topic rows, with the request's existing assessment run and budget. It never
// creates a citation line and never labels a row complete on its own.

const { learningPlanColumnRoles } = require("../../templates");
const { extractRequestedConcepts } = require("./requested-concepts");
const { planSectionReferenceCitations } = require("./reference-postprocess");

const KEY_SEPARATOR = "\u0000";
const NOT_ASSESSED_REASON = "Coverage was not assessed after the blank topic cell was repaired.";

/** Parse the `section\u0000rowIndex\u0000field` key emitted by blank-cell repair. */
function parseRepairKey(key) {
  const parts = String(key ?? "").split(KEY_SEPARATOR);
  if (parts.length !== 3) return null;
  const [section, rawIndex, field] = parts;
  const rowIndex = Number(rawIndex);
  if (!section || !field || !Number.isInteger(rowIndex) || rowIndex < 0) return null;
  return { section, rowIndex, field };
}

/**
 * Repaired TOPIC rows only, grouped by learning-plan loop name. A DLO or any
 * other non-topic repair is intentionally absent: it cannot change the topic
 * requirements the citation planner reads, so it must not trigger a re-plan.
 *
 * @param {{structure?: object, applied?: string[]}} args
 * @returns {Object<string, number[]>} loop name -> sorted row indices
 */
function repairedTopicRows({ structure, applied = [] } = {}) {
  const loops = new Map((structure?.loops ?? [])
    .filter(entry => entry?.semantic?.confirmed === true && entry.semantic.role === "learning_plan")
    .map(entry => [entry.name, entry]));
  const rowsByLoop = new Map();
  for (const key of Array.isArray(applied) ? applied : []) {
    const parsed = parseRepairKey(key);
    if (!parsed) continue;
    const loop = loops.get(parsed.section);
    if (!loop) continue;
    const { topicField } = learningPlanColumnRoles(loop);
    if (!topicField || parsed.field !== topicField) continue;
    if (!rowsByLoop.has(loop.name)) rowsByLoop.set(loop.name, new Set());
    rowsByLoop.get(loop.name).add(parsed.rowIndex);
  }
  return Object.fromEntries([...rowsByLoop].map(([name, rows]) =>
    [name, [...rows].sort((left, right) => left - right)]));
}

function plainTopic(row, topicField) {
  return String(row?.[topicField] ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Attach an honest, non-fabricated review to a repaired row that has no
 * mapping. The reviewer is told coverage was not assessed; the row is never
 * labeled complete and no citation text is written.
 */
function markRowNotAssessed({ row, rowIndex, topicField, reason }) {
  if (!row || typeof row !== "object" || row.referenceMapping || row.referenceReview) return false;
  const topic = plainTopic(row, topicField);
  row.referenceReview = {
    rowIndex,
    status: "needs_review",
    evidenceStatus: "unavailable",
    advisoryVerdict: "unsupported",
    ...(topic ? { uncoveredSubtopics: [topic] } : {}),
    rowStatus: "unavailable",
    coverageAssessment: "not_assessed_after_repair",
    reasonCode: "coverage_not_assessed_after_repair",
    note: reason,
  };
  return true;
}

function annotateRepairedRows({ suggestion, structure, repairedRows = {}, reason }) {
  const loops = new Map((structure?.loops ?? []).map(entry => [entry.name, entry]));
  for (const [name, rowIndices] of Object.entries(repairedRows)) {
    const loop = loops.get(name);
    const { topicField } = learningPlanColumnRoles(loop);
    for (const rowIndex of rowIndices) {
      markRowNotAssessed({ row: suggestion?.[name]?.[rowIndex], rowIndex, topicField, reason });
    }
  }
}

// The planner is called on the whole section so row indices and existing
// mappings stay meaningful, but only the repaired rows are writable. Keep
// every other row byte-for-byte identical: the planner may add loop-wide
// diagnostics or normalize a placeholder cell, which must not leak into rows
// this request did not repair.
function restoreUnscopedRows({ working, suggestion, repairedRows }) {
  for (const [name, rowIndices] of Object.entries(repairedRows)) {
    const workingRows = working?.[name];
    const originalRows = suggestion?.[name];
    if (!Array.isArray(workingRows) || !Array.isArray(originalRows)) continue;
    const scoped = new Set(rowIndices);
    workingRows.forEach((row, index) => {
      if (scoped.has(index) || originalRows[index] === undefined) return;
      workingRows[index] = structuredClone(originalRows[index]);
    });
  }
}

/**
 * Re-plan weekly citations for the repaired topic rows only.
 *
 * @param {object} args
 * @param {object} args.suggestion - post-repair generated contents
 * @param {object} args.structure - template structure
 * @param {{applied?: string[]}} [args.repaired] - blank-cell repair result
 * @param {string[]} [args.applied] - convenience form of repaired.applied
 * @param {object} [args.assessmentRun] - the request's run; never replaced
 * @param {object} [args.decisionCache] - the request's cache; never replaced
 * @param {string[]|null} [args.allowedKeys] - writable citation sections from
 *   the original planner pass; null leaves reference sections unrestricted
 *   while planKeys still limits the re-plan to repaired loops
 * @param {Function} [args.planner] - injection seam for tests
 * @returns {Promise<{suggestion: object, repairedRows: object, replanned: boolean, error: string|null}>}
 */
async function replanRepairedTopicCitations({
  suggestion,
  structure,
  repaired = null,
  applied = null,
  assessmentRun = null,
  decisionCache = null,
  catalogEvidence = null,
  course = null,
  currentContents = {},
  instruction = "",
  citationRequest = null,
  referenceEvidenceByKey = {},
  requestedConcepts = null,
  selectedBooks = [],
  priorityBookIds = [],
  exclusiveBooks = false,
  callModel = null,
  onEvent = null,
  allowedKeys = null,
  signal,
  planner = planSectionReferenceCitations,
} = {}) {
  signal?.throwIfAborted();
  const repairedRows = repairedTopicRows({ structure, applied: applied ?? repaired?.applied ?? [] });
  const loopNames = Object.keys(repairedRows);
  if (!loopNames.length) return { suggestion, repairedRows, replanned: false, error: null };

  const unscoped = () => {
    const annotated = structuredClone(suggestion);
    annotateRepairedRows({ suggestion: annotated, structure, repairedRows, reason: NOT_ASSESSED_REASON });
    return annotated;
  };

  // The planner may not create its own run: that would reset the shared
  // 32-call / 4-minute allowance this request already spent.
  if (!assessmentRun) {
    console.warn("[ai/generation] repaired-topic citation re-plan skipped: the request has no assessment run.");
    return { suggestion: unscoped(), repairedRows, replanned: false, error: "assessment_run_unavailable" };
  }

  const working = structuredClone(suggestion);
  const concepts = Array.isArray(requestedConcepts) ? requestedConcepts : extractRequestedConcepts(instruction);
  // Reference sections stay writable only when the original planner pass had
  // them. Plan keys are separate: only repaired loops may be re-planned even
  // when every reference view remains writable (the chunked/full shape).
  const plannerAllowedKeys = Array.isArray(allowedKeys)
    ? [...new Set([...loopNames, ...allowedKeys])]
    : null;
  try {
    await planner(working, structure, {
      signal,
      assessmentRun,
      // Pass the same cache object as well as the run so an injected/fake
      // planner (and any future planner API) cannot silently fork it.
      decisionCache: decisionCache ?? assessmentRun.decisionCache,
      catalogEvidence,
      course,
      currentContents,
      instruction,
      citationRequest,
      referenceEvidenceByKey: referenceEvidenceByKey ?? {},
      ...(concepts.length ? { requestedConcepts: concepts } : {}),
      selectedBooks,
      priorityBookIds,
      exclusiveBooks: exclusiveBooks === true,
      callModel,
      onEvent,
      // `planKeys` is the loop scope; `allowedKeys` is the writable
      // citation-section scope. Keeping them separate lets a bibliography
      // membership template write the lines its repaired rows cite without
      // re-planning any learning plan that had no repaired topic.
      planKeys: loopNames,
      ...(plannerAllowedKeys ? { allowedKeys: plannerAllowedKeys } : {}),
      scopedRowIndices: repairedRows,
      // A fresh map for this pass: the request's cached plan would take the
      // finalization branch and early-return, leaving the repaired rows unseen.
      citationPlans: new Map(),
    });
    // Keep rows outside the repaired set exactly as they were: only the
    // repaired topic rows may gain metadata or change a citation cell.
    restoreUnscopedRows({ working, suggestion, repairedRows });
    // A planner can legitimately produce no mapping (for example an
    // assessment-only topic). The repaired row still needs honest metadata.
    annotateRepairedRows({
      suggestion: working,
      structure,
      repairedRows,
      reason: "The citation planner produced no weekly coverage for this repaired topic; coverage was not assessed.",
    });
    return { suggestion: working, repairedRows, replanned: true, error: null };
  } catch (error) {
    if (signal?.aborted || error?.name === "AbortError") throw error;
    const message = String(error?.message ?? error).replace(/[\r\n]+/g, " ").slice(0, 300);
    console.warn(`[ai/generation] repaired-topic citation re-plan failed: ${message}`);
    // Start over from the post-repair suggestion: a throw may have left a
    // partially written mapping behind, and a partial pass must not persist.
    const annotated = structuredClone(suggestion);
    annotateRepairedRows({
      suggestion: annotated,
      structure,
      repairedRows,
      reason: `${NOT_ASSESSED_REASON} ${message}`,
    });
    return { suggestion: annotated, repairedRows, replanned: false, error: message };
  }
}

module.exports = {
  replanRepairedTopicCitations,
  repairedTopicRows,
  parseRepairKey,
  NOT_ASSESSED_REASON,
};
