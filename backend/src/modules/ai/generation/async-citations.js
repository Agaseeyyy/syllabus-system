"use strict";

// §145 — async citations as two immutable proposals, behind AI_ASYNC_CITATIONS.
//
// Default FALSE. With the flag off no caller takes this path: ai.service.js
// runs the in-pass citation planner and persists exactly one proposal, as
// before. With the flag on, a fill/segment run returns its CONTENT proposal
// first and this module builds a SECOND, references-only proposal afterwards.
//
// This file is pure on purpose: it decides eligibility and shapes the second
// proposal. The planner, judges, caps, additivity guards and persistence stay
// in ai.service.js / proposal-service.js, so the deferred pass reuses the
// exact same contracts instead of forking them.

const proposalService = require("./proposal-service");
const { liftReferenceMetadata } = require("./reference-postprocess");
const { learningPlanColumnRoles } = require("../../templates");

const PHASE = Object.freeze({ CONTENT: "content", REFERENCES: "references" });
const MARKER = "asyncCitations";

/** Only the literal string "true" enables the deferred flow. */
function asyncCitationsEnabled(env = process.env) {
  return String(env.AI_ASYNC_CITATIONS ?? "").trim().toLowerCase() === "true";
}

/** A citable learning plan must be a confirmed loop with real generated rows. */
function hasCitablePlan(rows, structure) {
  return (structure?.loops ?? []).some(entry =>
    entry?.semantic?.confirmed === true &&
    entry.semantic.role === "learning_plan" &&
    Array.isArray(rows?.[entry.name]) && rows[entry.name].length > 0);
}

/**
 * Defer only on the durable fresh-generation (fill/segment) route. Bounded
 * edits keep their today's in-pass citation path even when the flag is on, so
 * the kill switch cannot widen behavior outside the measured route.
 */
function shouldDeferCitations({
  env = process.env,
  freshGeneration = false,
  syllabusId = null,
  proposedRows = null,
  structure = null,
} = {}) {
  if (!asyncCitationsEnabled(env) || !freshGeneration || !syllabusId) return false;
  return hasCitablePlan(proposedRows, structure);
}

/** The marker carried on every references group, replayable after a reload. */
function referencesMarker(proposal) {
  for (const group of proposal?.groups ?? []) {
    const marker = group?.metadata?.[MARKER];
    if (marker?.phase === PHASE.REFERENCES) return marker;
  }
  return null;
}

function isReferencesProposal(proposal) {
  return Boolean(referencesMarker(proposal));
}

/**
 * The draft state the content proposal writes. The references proposal is
 * planned and fingerprinted against THIS state, not the pre-content draft:
 * that is what makes apply-after-content conflict-free while a topic edited
 * between the two applies still drops its stale citation honestly.
 */
function buildProposedContents(currentContents, contentProposal) {
  const proposed = structuredClone(currentContents ?? {});
  for (const group of contentProposal?.groups ?? []) {
    if (group?.targetSection) proposed[group.targetSection] = structuredClone(group.changes);
  }
  return proposed;
}

/**
 * Build the second proposal from the citation planner's output over the
 * CONTENT proposal's rows. It writes only the learning-plan references column
 * (REFINE/cells patches), never topic text, and carries the same binding
 * metadata the in-pass path puts on the content group. No persistence here:
 * ai.service.js persists after the content proposal has been surfaced.
 *
 * @returns {object|null} a validated, in-memory proposal, or null when the
 *   planner produced no reference cell worth proposing.
 */
function buildReferencesProposal({
  plannedRows,
  contentProposal,
  structure,
  baselineContents,
  curriculumContext = null,
  course = null,
} = {}) {
  const groups = [];
  for (const entry of structure?.loops ?? []) {
    if (entry?.semantic?.role !== "learning_plan") continue;
    const rows = plannedRows?.[entry.name];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const { referencesField } = learningPlanColumnRoles(entry);
    if (!referencesField) continue;
    const sourceGroup = (contentProposal?.groups ?? []).find(group => group.targetSection === entry.name);
    const patches = {};
    const cells = [];
    for (const [rowIndex, row] of rows.entries()) {
      if (!row || typeof row !== "object") continue;
      const cell = row[referencesField];
      const hadMapping = Boolean(row.referenceMapping);
      const contentCell = sourceGroup?.changes?.[rowIndex]?.[referencesField];
      // CARE/empty rows with no planned binding are not written at all, so the
      // references proposal is additive and leaves those cells untouched.
      if (!hadMapping && (typeof cell !== "string" || cell === contentCell)) continue;
      patches[String(rowIndex)] = { [referencesField]: typeof cell === "string" ? cell : "" };
      cells.push(`${rowIndex}:${referencesField}`);
    }
    if (!cells.length) continue;
    const metadata = {
      ...liftReferenceMetadata(rows),
      ...(sourceGroup?.metadata?.referenceEvidence?.length ? { referenceEvidence: sourceGroup.metadata.referenceEvidence } : {}),
      ...(sourceGroup?.metadata?.contextReadKeys?.length ? { contextReadKeys: sourceGroup.metadata.contextReadKeys } : {}),
      ...(sourceGroup?.metadata?.citationRequest ? { citationRequest: sourceGroup.metadata.citationRequest } : {}),
      [MARKER]: {
        phase: PHASE.REFERENCES,
        contentProposalId: contentProposal?.proposalId ?? null,
        deferredFromRequestId: contentProposal?.requestId ?? null,
      },
    };
    groups.push({
      id: `group_${groups.length + 1}`,
      operation: "REFINE",
      targetSection: entry.name,
      authorization: { mode: "cells", targetSection: entry.name, cells },
      changes: patches,
      metadata,
      constraints: proposalService.deriveSectionConstraints({
        targetSection: entry.name,
        curriculumContext,
        currentContents: baselineContents,
        structure,
      }),
    });
  }
  if (!groups.length) return null;

  // No requestId: a references proposal must never replay or collide with the
  // content proposal's unique request id (persistProposal treats that id as a
  // one-request-only key and would 409 on the different delta).
  const proposal = proposalService.createProposal({
    syllabusId: contentProposal?.syllabusId,
    actorId: contentProposal?.actorId,
    baseUpdatedAt: contentProposal?.baseUpdatedAt,
    standardsRevision: contentProposal?.standardsRevision,
    requestId: undefined,
    instruction: `${contentProposal?.instruction ?? ""} (deferred references)`.trim(),
    template: structure,
    course,
    baselineContents,
    groups,
  });
  // A references-only group writes no topic text, so it must not pin the whole
  // section's fingerprint: a topic edited between the two applies would
  // otherwise 409 at verifyBaselines BEFORE the stale-binding guard can drop
  // that row's citation honestly (§120/§121 behavior). Dependency hashes stay —
  // a changed course outcome / bibliography still conflicts — and apply's
  // integrity + additivity checks still bound the edit to the references cell.
  for (const group of proposal.groups) {
    if (group.baseline) group.baseline.targetHash = undefined;
  }
  const validation = proposalService.validateProposal(proposal, baselineContents, { structure });
  if (!validation.valid) {
    throw new Error(`Deferred references proposal failed validation: ${validation.errors.join(" ")}`);
  }
  return proposal;
}

module.exports = {
  PHASE,
  MARKER,
  asyncCitationsEnabled,
  hasCitablePlan,
  shouldDeferCitations,
  referencesMarker,
  isReferencesProposal,
  buildProposedContents,
  buildReferencesProposal,
};
