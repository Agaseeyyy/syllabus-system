"use strict";

const crypto = require("crypto");
const { prisma } = require("../../../shared/lib/db");
const { AppError } = require("../../../shared/utils/AppError");
const {
  ClarificationOptionSchema,
  formatGradingCriteria,
  getGradingColumnRole,
  normalizeGradingCriteriaParentheses,
  withGradingCriteriaParenthesisCount,
} = require("@syllabus-system/shared");
const {
  validateLearningPlanDelta,
  validateCourseOutcomesDelta,
  validateRubricDelta,
  validateReferencesDelta,
  verifyPreservationInvariants,
  collectAuthorizedCells,
  hashValue,
  weekNumberFrom,
  weekViolations,
} = require("./delta-validator");
const { applyGroupToContents, dedupeAdditions } = require("./delta-merger");
const { learningPlanColumnRoles, fieldByMeaning } = require("../../templates");
const {
  sectionRoleOf,
  sectionsWithRole,
  findStructureEntry,
} = require("./intent-resolver");

const PROPOSAL_TTL_MS = 30 * 60 * 1000; // unapplied proposals expire after 30 min
const PRUNE_BATCH_LIMIT = 200; // bounded removal per insertion pass
const proposalsMemoryStore = new Map();

/**
 * Optimistic-concurrency fingerprint for one section.
 *
 * Server-derived row fields — the SDG interpretation cache and the reference
 * provenance the citation pipeline writes — are not instructor content, and the
 * editor never holds them. Including them would split the fingerprint between
 * the bytes a proposal was planned against (the form snapshot) and the bytes an
 * apply re-reads (the stored draft), which conflicts every acceptance of a
 * section the references engine has ever annotated. So the check keeps row
 * identity, SDG selections, and every column the template declares, and nothing
 * else. Passing the declared entry is what keeps both sides symmetric.
 */
function hashSectionContent(value, entry) {
  const declared = entry?.fields?.length ? new Set(entry.fields.map(field => field?.name)) : null;
  const project = row => {
    if (!row || typeof row !== "object") return row;
    return Object.fromEntries(Object.entries(row).filter(([key]) =>
      key !== "_sdgMapping"
      && (!declared || declared.has(key) || key === "_rowId" || key === "_sdgIds")));
  };
  return hashValue(Array.isArray(value) ? value.map(project) : value);
}

function loopEntryFor(structure, key) {
  return (structure?.loops ?? []).find(loop => loop.name === key) ?? null;
}

/**
 * Re-apply the standards resolver's grading-criteria normalization once.
 *
 * `formatGradingCriteria` wraps a criterion description in one outer pair of
 * parentheses. On content that already carries a redundant/cosmetic run of
 * parentheses (for example a criteria cell saved by a draft PATCH with an
 * unbalanced `(...))` pair) the helper's `isWrappedInParentheses` check does
 * not recognize the existing run, so every resolution pass adds another pair.
 * That makes the fingerprint depend on how many times the content passed through
 * the resolver, not on what the instructor actually wrote: generation reads a
 * content snapshot that has been resolved a different number of times than the
 * snapshot apply re-reads, and a no-op accept is falsely reported as drift.
 *
 * This helper replays exactly that pure, synchronous transformation so a
 * dependency comparison can accept any normalization pass of the same logical
 * content (see `hashSectionContentVariants`). It never touches percentages,
 * row identities or any other column: a real edit to a dependency still
 * changes every fingerprint and still conflicts.
 */
function reformatGradingCriteria(value, entry) {
  if (!Array.isArray(value) || !entry || !Array.isArray(entry.fields)) return null;
  const bindings = Array.isArray(entry.gradingRowBindings) ? entry.gradingRowBindings : [];
  const criteriaFields = entry.fields.filter(field => getGradingColumnRole(field) === "criteria");
  if (!criteriaFields.length) return null;
  let changed = false;
  const rows = value.map((row, index) => {
    if (!row || typeof row !== "object") return row;
    let next = row;
    for (const field of criteriaFields) {
      const raw = row[field.name];
      if (typeof raw !== "string" || !raw.trim()) continue;
      const formatted = formatGradingCriteria(raw, bindings[index] ?? "");
      if (formatted !== raw) {
        if (next === row) next = { ...row };
        next[field.name] = formatted;
        changed = true;
      }
    }
    return next;
  });
  return changed ? rows : null;
}

/**
 * Fingerprints a dependency at every normalization pass reachable from the
 * current content. A stored baseline hashed after N resolution passes matches
 * the same logical content hashed after M passes, as long as the only
 * difference between passes is the cosmetic parenthesis run above. A real
 * content change is present in every variant and is never hidden by this.
 */
const MAX_NORMALIZATION_PASSES = 4;
const MAX_CRITERIA_PAIR_RUN = 64;
function hashSectionContentVariants(value, entry, maxExtraPasses = MAX_NORMALIZATION_PASSES) {
  const hashes = new Set([hashSectionContent(value, entry)]);
  let current = value;
  for (let pass = 0; pass < maxExtraPasses; pass++) {
    const next = reformatGradingCriteria(current, entry);
    if (!next) break;
    current = next;
    hashes.add(hashSectionContent(current, entry));
  }
  // `formatGradingCriteria` is now idempotent, so the forward replay above
  // converges immediately. A dependency baseline may nevertheless have been
  // fingerprinted at a different (usually lower) pass count than the current
  // draft, because the cosmetic outer-parenthesis run on a criteria cell grows
  // on every resolver pass. Reconstruct the same inner content with a different
  // number of outer pairs so an old baseline still matches. Only that cosmetic
  // run varies: real edits to criteria text, percentages or any other column
  // are present in every variant and still conflict. This stays dependency-only
  // (the target hash is never relaxed).
  if (Array.isArray(value) && entry && Array.isArray(entry.fields)) {
    for (const field of entry.fields) {
      if (getGradingColumnRole(field) !== "criteria") continue;
      for (let rowIndex = 0; rowIndex < value.length; rowIndex++) {
        const cell = value[rowIndex]?.[field.name];
        if (typeof cell !== "string" || !cell.trim()) continue;
        // Only cosmetic runs of more than one pair need reconstruction. A
        // single pair is legitimate content and must not be multiplied.
        if (normalizeGradingCriteriaParentheses(cell) === cell) continue;
        for (let count = 1; count <= MAX_CRITERIA_PAIR_RUN; count++) {
          const rebuilt = withGradingCriteriaParenthesisCount(cell, count);
          if (rebuilt === cell) continue;
          const rows = value.map((row, i) => i === rowIndex ? { ...row, [field.name]: rebuilt } : row);
          hashes.add(hashSectionContent(rows, entry));
        }
      }
    }
  }
  return [...hashes];
}

function pruneExpiredProposals() {
  let removed = 0;
  for (const [id, proposal] of proposalsMemoryStore) {
    if (removed >= PRUNE_BATCH_LIMIT) break;
    // Applied receipts live for the syllabus lifetime; only unapplied
    // payloads are ever removed.
    if (
      proposal.status !== "APPLIED" &&
      !(Array.isArray(proposal.appliedGroupIds) && proposal.appliedGroupIds.length > 0) &&
      new Date(proposal.expiresAt).getTime() < Date.now()
    ) {
      proposalsMemoryStore.delete(id);
      removed++;
    }
  }
}

// Policies use confirmed template roles; labels never infer a policy.
function sectionRoleWithFallback(section, structure) {
  return sectionRoleOf(section, structure);
}

function isLearningPlanSection(section, structure) {
  return sectionRoleWithFallback(section, structure) === "learning_plan";
}

// The operations an authorized target shape may be executed as. A group cannot
// carry an authorization for one operation and be recorded as another.
const AUTHORIZED_OPERATIONS = {
  document_operations: ["REFINE"],
  append_rows: ["APPEND"],
  append_text: ["APPEND"],
  append_rubric_criterion: ["APPEND"],
  append_rubric_level: ["APPEND"],
  append_references: ["APPEND"],
  cells: ["REFINE"],
  text_range: ["REFINE"],
  html_text_ranges: ["REFINE"],
  html_append_criteria: ["APPEND"],
  html_append_levels: ["APPEND"],
  content_ranges: ["REFINE"],
  content_table_rows: ["APPEND"],
  content_table_columns: ["APPEND"],
  replace_row: ["REPLACE"],
  delete_row: ["DELETE"],
  section_rows: ["REGENERATE"],
  section_text: ["REGENERATE", "REPLACE"],
};

/**
 * Defense in depth for frozen authorization: the recorded group must still
 * describe the exact target the instructor asked for. Checked at generation and
 * again at apply, against the persisted group.
 */
function authorizationMismatches(group) {
  const authorization = group?.authorization;
  if (!authorization || !authorization.mode) return [];
  const errors = [];
  const allowed = AUTHORIZED_OPERATIONS[authorization.mode];
  if (!allowed) {
    errors.push(`Group "${group.id}" carries an unknown authorization mode "${authorization.mode}".`);
    return errors;
  }
  if (!allowed.includes(group.operation)) {
    errors.push(
      `Group "${group.id}" is recorded as ${group.operation} but its authorized target only permits ${allowed.join(" / ")}.`,
    );
  }
  if (authorization.targetSection && authorization.targetSection !== group.targetSection) {
    errors.push(
      `Group "${group.id}" targets "${group.targetSection}" but the instruction authorized "${authorization.targetSection}".`,
    );
  }
  if (
    Number.isInteger(authorization.rowIndex) &&
    Number.isInteger(group.targetRowIndex) &&
    authorization.rowIndex !== group.targetRowIndex
  ) {
    errors.push(`Group "${group.id}" moved its target row from ${authorization.rowIndex + 1} to ${group.targetRowIndex + 1}.`);
  }
  if (
    authorization.mode === "text_range" &&
    group.changes &&
    typeof group.changes === "object" &&
    group.changes.findText !== undefined &&
    group.changes.findText !== authorization.findText
  ) {
    errors.push(
      `Group "${group.id}" claims an edited text range other than the authorized ${JSON.stringify(authorization.findText)}.`,
    );
  }
  if (authorization.mode === "cells" && Array.isArray(authorization.cells)) {
    const patches = Number.isInteger(group.targetRowIndex ?? authorization.rowIndex)
      ? [[group.targetRowIndex ?? authorization.rowIndex, group.changes?.patch ?? group.changes]]
      : Object.entries(group.changes ?? {});
    for (const [rowIndex, patch] of patches) {
      if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
        errors.push(`Group "${group.id}" has an invalid cell patch.`);
        continue;
      }
      for (const field of Object.keys(patch)) {
        if (field === "rowIndex") continue;
        const cell = `${rowIndex}:${field}`;
        if (!authorization.cells.includes(cell)) {
          errors.push(`Group "${group.id}" changes cell "${cell}", which the instruction did not authorize.`);
        }
      }
    }
  }
  return errors;
}

/**
 * Canonical dependency map, expressed in ROLES: the sections whose content fed
 * the delta this group proposes. A dependency is stale when it changed between
 * proposal creation and apply, so the apply must conflict rather than merge a
 * delta computed against content that no longer exists.
 */
const SECTION_DEPENDENCY_ROLES = {
  learning_plan: ["course_outcomes", "grading_system"],
  course_outcomes: ["learning_plan"],
  grading_system: ["learning_plan", "course_outcomes"],
  references: ["learning_plan", "course_outcomes"],
  rubric: ["learning_plan", "course_outcomes", "grading_system"],
  alignment: ["course_outcomes", "learning_plan"],
};

/**
 * ACTUAL template keys whose sections the target depends on. Roles are the
 * lookup vocabulary; the returned names are the keys persisted in contents —
 * hashing by a role name ("course_outcomes") that the template never uses
 * would fingerprint nothing.
 */
function dependencySectionsFor(targetSection, structure) {
  const role = sectionRoleOf(targetSection, structure);
  if (!role) return [];
  const keys = new Set();
  for (const dependencyRole of SECTION_DEPENDENCY_ROLES[role] ?? []) {
    for (const key of sectionsWithRole(structure, dependencyRole)) {
      if (key && key !== targetSection) keys.add(key);
    }
  }
  return [...keys];
}

// Field/loop flags that decide what the AI may write: a re-analysis that
// locks a column, changes a role binding or flips the value source invalidates
// every proposal generated against the previous shape.
function identityEntry(entry) {
  return {
    name: String(entry?.name ?? ""),
    semantic: entry?.semantic ?? null,
    binding: String(entry?.binding ?? ""),
    locked: Boolean(entry?.locked),
    valueSource: entry?.valueSource ?? null,
    aiEnabled: entry?.aiConfig?.enabled !== false,
    required: Boolean(entry?.required),
    richText: Boolean(entry?.richText),
    resourceContent: entry?.resourceContent ?? null,
    referencePurpose: entry?.referencePurpose ?? null,
    minRows: entry?.minRows ?? null,
    maxRows: entry?.maxRows ?? null,
    source: entry?.source ?? null,
    rendering: entry?.rendering ?? null,
    geometry: entry?.geometry ?? null,
    protectedColIndices: entry?.protectedColIndices ?? [],
    templateRows: entry?.templateRows ?? [],
    gradingRowBindings: entry?.gradingRowBindings ?? [],
    fields: (Array.isArray(entry?.fields) ? entry.fields : [])
      .map((field) => {
        const shape = typeof field === "string" ? { name: field } : field;
        return {
          name: String(shape?.name ?? ""),
          semantic: shape?.semantic ?? null,
          binding: String(shape?.binding ?? ""),
          locked: Boolean(shape?.locked),
          valueSource: shape?.valueSource ?? null,
          required: Boolean(shape?.required),
          richText: Boolean(shape?.richText),
          source: shape?.source ?? null,
          choiceCatalogKey: shape?.choiceCatalogKey ?? null,
        };
      }),
  };
}

function templateIdentity(structure) {
  if (!structure || typeof structure !== "object") return undefined;
  const sorted = (entries) =>
    (Array.isArray(entries) ? entries : [])
      .map(identityEntry)
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { loops: sorted(structure.loops), variables: sorted(structure.variables) };
}

function courseIdentity(course) {
  if (!course || typeof course !== "object") return undefined;
  const source = Array.isArray(course) ? course[0] : course;
  const identity = {
    courseCode: source?.courseCode ?? source?.code ?? null,
    title: source?.title ?? source?.name ?? null,
  };
  if (identity.courseCode === null && identity.title === null) return undefined;
  return identity;
}

function computeHash(identity) {
  return identity === undefined || identity === null ? undefined : hashValue(identity);
}

/**
 * The immutable identity of the request a proposal answers: who asked, against
 * which draft and template, for which authorized delta. Two generation runs
 * share an identity only when they answer the same request.
 */
function requestIdentity(proposal, instruction = "") {
  if (!proposal || typeof proposal !== "object") return undefined;
  return {
    instructionHash: hashValue(instruction.trim()),
    syllabusId: proposal.syllabusId ?? null,
    actorId: proposal.actorId ?? null,
    baseUpdatedAt: proposal.baseUpdatedAt ?? null,
    standardsRevision: proposal.standardsRevision ?? null,
    templateHash: proposal.templateHash ?? null,
    courseHash: proposal.courseHash ?? null,
    request: (proposal.groups ?? []).map((group) => ({
      operation: group?.operation ?? null,
      targetSection: group?.targetSection ?? null,
      targetRowIndex: group?.targetRowIndex ?? null,
      minimumAdditions: group?.minimumAdditions ?? null,
      authorization: group?.authorization ?? null,
      changes: group?.changes ?? null,
      inputHash: group?.metadata?.inputHash ?? null,
    })),
  };
}

/**
 * Constraints for update validation, derived from the authoritative course
 * context and the rows actually saved in the draft. Nothing is invented:
 * unknown term length or unmarked CARE weeks simply skip those checks.
 */
function deriveSectionConstraints({
  targetSection,
  curriculumContext,
  currentContents,
  structure = null,
}) {
  const weeks = Number(curriculumContext?.weeks);
  const termWeeks = Number.isInteger(weeks) && weeks > 0 ? weeks : undefined;

  const isPlan = isLearningPlanSection(targetSection, structure);
  // CARE weeks are read out of the columns the template DECLARES for them, so a
  // matrix naming its columns "duration"/"content_area" still yields the right
  // weeks — and a template that declares no marker column yields none instead of
  // classifying rows by a name or a word inside the topic text.
  const columns = isPlan
    ? learningPlanColumnRoles(findStructureEntry(structure, targetSection))
    : {};
  const weekField = columns.weekField ?? null;
  const careField = columns.careWeekField ?? null;

  const careWeeks = new Set();
  const rows = Array.isArray(currentContents?.[targetSection])
    ? currentContents[targetSection]
    : [];
  if (weekField !== null && careField !== null) {
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const isCare = row[careField] === "care_week" || row[careField] === true;
      if (!isCare) continue;
      const n = weekNumberFrom(row[weekField]);
      if (!Number.isNaN(n)) careWeeks.add(n);
    }
  }

  return {
    termWeeks,
    careWeeks: isPlan && careWeeks.size > 0
      ? [...careWeeks].sort((a, b) => a - b)
      : undefined,
  };
}

function decorateGroup(rawGroup, { baselineContents, constraints, structure }) {
  const targetSection = rawGroup.targetSection;
  const authorization = rawGroup.authorization ?? null;
  const baseline = baselineContents ?? {};
  const group = {
    id: rawGroup.id ?? `group_${crypto.randomBytes(4).toString("hex")}`,
    operation: rawGroup.operation,
    targetSection,
    minimumAdditions: rawGroup.minimumAdditions,
    // Server-owned scope, decided before generation. A model-supplied index
    // never moves the target: authorization wins over the raw group.
    targetRowIndex: authorization?.rowIndex ?? rawGroup.targetRowIndex,
    authorization: authorization ?? undefined,
    authorizationSummary: rawGroup.authorizationSummary ?? undefined,
    changes: rawGroup.changes,
    metadata: rawGroup.metadata,
  };

  // APPEND onto an existing array: keep only the true additions. A model
  // echo of the whole array can never duplicate originals at apply time.
  if (
    group.operation === "APPEND" &&
    Array.isArray(group.changes) &&
    Array.isArray(baseline[targetSection])
  ) {
    group.changes = dedupeAdditions(baseline[targetSection], group.changes);
  }

  // Server-owned authorization for REFINE cell/text ranges.
  const authorizedCells = collectAuthorizedCells(group);
  if (authorizedCells) group.authorizedCells = [...authorizedCells];

  // Baseline fingerprints captured at proposal creation — the exact bytes
  // the delta was computed against.
  const citationDependencies = rawGroup.metadata?.referenceMapping?.length
    ? [...(structure?.variables ?? []), ...(structure?.loops ?? [])]
      .filter(entry => entry.binding === "course_description" ||
        (entry.semantic?.role === "references" || entry.resourceContent === "references" || entry.resourceContent === "mixed") &&
        rawGroup.metadata.referenceMapping.some(mapping => mapping.sourceMembership !== "weekly"))
      .map(entry => entry.name)
    : [];
  const dependencies = [...new Set([...(rawGroup.metadata?.contextReadKeys ?? dependencySectionsFor(targetSection, structure)), ...citationDependencies])].filter(key => key !== targetSection);
  group.baseline = {
    hashVersion: 2,
    targetHash: hashSectionContent(baseline[targetSection], loopEntryFor(structure, targetSection)),
    dependencyHashes: Object.fromEntries(
      dependencies.map((dep) => [dep, hashSectionContent(baseline[dep], loopEntryFor(structure, dep))]),
    ),
  };

  const groupConstraints = rawGroup.constraints ?? constraints;
  if (groupConstraints && (rawGroup.constraints || group.operation === "APPEND" || group.authorization?.mode === "document_operations")) {
    // A segment run regenerates several sections at once, so constraints are
    // resolved per target: CARE weeks only exist on the learning plan. A
    // server-computed schedule group carries its own term/CARE constraints.
    group.constraints = groupConstraints;
  }

  // Review contract per group. A merged proposal can carry both engines, and the
  // decision payload each group needs follows the group, not the proposal: an
  // operations group answers per operation, everything else per field or cell.
  group.contractVersion = authorization?.mode === "document_operations" ? 3 : 2;

  return group;
}

function createProposal({
  syllabusId,
  actorId,
  baseUpdatedAt,
  standardsRevision,
  requestId,
  instruction = "",
  template = null,
  course = null,
  baselineContents = null,
  constraints = null,
  intent = null,
  changes = null,
  groups = null,
  promptVersion = "2.0",
  model = null,
  unfulfilledFacets = null,
  // Structured follow-up for a partially fulfilled request (handoff §29). The
  // server owns the shape; it is never free text and never a model decision.
  clarification = null,
}) {
  const proposalId = `prop_${crypto.randomBytes(12).toString("hex")}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + PROPOSAL_TTL_MS);

  const decorateOptions = {
    baselineContents: baselineContents ?? {},
    constraints: constraints ?? {},
    structure: template,
  };

  let proposalGroups;
  if (Array.isArray(groups)) {
    proposalGroups = groups.map((g) => decorateGroup(g, decorateOptions));
  } else if (intent && !intent.requiresClarification && !intent.rejected) {
    proposalGroups = [
      decorateGroup(
        {
          id: "group_1",
          operation: intent.operation,
          targetSection: intent.targetSection,
          minimumAdditions: intent.minimumAdditions,
          changes,
        },
        decorateOptions,
      ),
    ];
  } else {
    proposalGroups = [];
  }

  const proposal = {
    proposalId,
    syllabusId: syllabusId || "temp",
    actorId: actorId || "anonymous",
    requestId: requestId || undefined,
    baseUpdatedAt: baseUpdatedAt || now.toISOString(),
    standardsRevision: standardsRevision || undefined,
    templateHash: computeHash(templateIdentity(template)),
    courseHash: computeHash(courseIdentity(course)),
    contextHash: undefined,
    promptVersion,
    model: model || undefined,
      // Facets this request could not deliver, carried with the review so the
    // instructor sees an incomplete proposal as incomplete.
    unfulfilledFacets: unfulfilledFacets?.length ? unfulfilledFacets : undefined,
    // A question attached to group metadata must also travel at proposal level:
    // the generation job returns this in-memory object, while a reload reads the
    // DB through fromRecord (which derives the same field). Without this, the
    // live review card is missing until the instructor reloads (§151).
    clarification: clarification ?? clarificationFromGroups(proposalGroups),

  // Compatibility maximum: authoritative value is now per group. Kept as the
    // highest version present so a client that has not adopted per-group
    // decisions still sees an operations-capable proposal as v3.
    contractVersion: proposalGroups.some(group => group.authorization?.mode === "document_operations") ? 3 : 2,
    requiresClarification: Boolean(intent?.requiresClarification),
    clarificationPrompt: intent?.clarificationPrompt || null,
    groups: proposalGroups,
    expiresAt: expiresAt.toISOString(),
    createdAt: now.toISOString(),
    status: "PROPOSED",
  };

  // contextHash fingerprints the immutable REQUEST (who, which draft, which
  // authorized delta), not the draft contents — the content the delta was
  // computed against is already captured per group in baseline.targetHash and
  // baseline.dependencyHashes. Reusing the column keeps the schema stable and
  // makes a requestId replay exactly one request or conflict.
  proposal.contextHash = computeHash(requestIdentity(proposal, instruction));

  pruneExpiredProposals();
  proposalsMemoryStore.set(proposalId, proposal);
  return proposal;
}

/**
 * Returns the stored proposal without purging it: apply must distinguish
 * "not found" (404), "expired unapplied" (410) and "already applied" replay
 * (receipt survives past expiry).
 */
function getProposal(proposalId) {
  if (!proposalId) return null;
  return proposalsMemoryStore.get(proposalId) ?? null;
}

function saveProposal(proposal) {
  if (!proposal || !proposal.proposalId) return;
  proposalsMemoryStore.set(proposal.proposalId, proposal);
}

function isProposalExpired(proposal) {
  if (!proposal) return false;
  if (proposal.status === "APPLIED") return false;
  // A partially applied proposal never expires: the groups it still carries
  // answer the same instruction, and its receipt is already durable.
  if (Array.isArray(proposal.appliedGroupIds) && proposal.appliedGroupIds.length > 0) {
    return false;
  }
  return new Date(proposal.expiresAt).getTime() < Date.now();
}

// §54 FIX #4 — the pending list must not surface PROPOSED rows that would 410
// on click. Same expired predicate as the apply-path guard (isProposalExpired,
// above): expiresAt <= now is expired unless the proposal was applied or is
// partially applied. Records are converted with fromRecord first so the carve-
// outs and ISO-date handling are shared, not reimplemented.
function unexpiredProposals(records) {
  return (Array.isArray(records) ? records : [])
    .map((record) => fromRecord(record))
    .filter((proposal) => proposal && !isProposalExpired(proposal));
}

function validateProposal(proposal, currentContents, options = {}) {
  const errors = [];
  if (!proposal) return { valid: false, errors: ["Missing proposal."], candidateContents: currentContents };
  if (proposal.requiresClarification) {
    return {
      valid: false,
      errors: [proposal.clarificationPrompt || "Instruction requires clarification."],
      candidateContents: currentContents,
    };
  }

  const groups = proposal.groups || [];
  if (groups.length === 0) {
    return { valid: true, errors: [], candidateContents: currentContents };
  }

  const baseline = currentContents ?? {};
  const structure = options.structure ?? null;
  const authorizedUnion = new Set(groups.map((g) => g.targetSection));

  let candidateContents = JSON.parse(JSON.stringify(baseline));

  for (const group of groups) {
    errors.push(...authorizationMismatches(group));
    const targetEntry = findStructureEntry(structure, group.targetSection);
    if (group.operation === "REGENERATE" && Array.isArray(targetEntry?.fields) &&
      Array.isArray(group.changes) && group.changes.length < (targetEntry.minRows ?? 1)) {
      errors.push(`Table "${group.targetSection}" needs at least ${targetEntry.minRows ?? 1} row(s). Generate a new suggestion; the saved table must not be replaced with an incomplete result.`);
    }

    // A week column the template declares is bounded by the term in EVERY
    // section, not only the learning plan: an outline carrying a Week 20 row is
    // as invalid as a plan with one. Plan appends keep their own validator.
    const weekFieldName = Array.isArray(targetEntry?.fields) ? fieldByMeaning(targetEntry.fields, "week_range") : null;
    const planAppendChecked = weekFieldName && isLearningPlanSection(group.targetSection, structure) &&
      (!group.authorization || group.authorization.mode === "append_rows");
    if (weekFieldName && Array.isArray(group.changes) && !planAppendChecked) {
      const groupConstraints = options.constraints ?? group.constraints ?? {};
      for (const violation of weekViolations({
        candidate: group.changes,
        originals: Array.isArray(baseline[group.targetSection]) ? baseline[group.targetSection] : [],
        weekField: weekFieldName,
        termWeeks: groupConstraints.termWeeks,
        careWeeks: groupConstraints.careWeeks ?? [],
      })) errors.push(violation.message);
    }

    // Domain validation of the delta BEFORE merging (raw delta first —
    // coercion must not hide omissions).
    if (group.operation === "APPEND") {
      const groupConstraints = options.constraints ?? group.constraints ?? {};
      const role = sectionRoleWithFallback(group.targetSection, structure);
      if (role === "learning_plan" && (!group.authorization || group.authorization.mode === "append_rows")) {
        const loop = findStructureEntry(structure, group.targetSection);
        const columns = learningPlanColumnRoles(loop);
        const existingRows = Array.isArray(baseline[group.targetSection])
          ? baseline[group.targetSection]
          : [];
        const additions = Array.isArray(group.changes)
          ? group.changes
          : Array.isArray(group.changes?.newRows)
            ? group.changes.newRows
            : [];
        const lpCheck = validateLearningPlanDelta({
          newRows: additions,
          existingRows,
          minimumAdditions: group.minimumAdditions,
          termWeeks: groupConstraints.termWeeks,
          careWeeks: groupConstraints.careWeeks,
          structure,
          targetSection: group.targetSection,
          ...(loop ? {
            requiredFields: [columns.weekField, columns.topicField].filter(Boolean),
            weekField: columns.weekField,
            careWeekField: columns.careWeekField,
          } : {}),
        });
        if (!lpCheck.valid) errors.push(...lpCheck.errors);
      } else if (role === "course_outcomes" && (!group.authorization || group.authorization.mode === "append_rows")) {
        const fields = findStructureEntry(structure, group.targetSection)?.fields ?? [];
        // Which column holds the code and which holds the statement is whatever
        // the template declares; a name pattern here once read a cell that was
        // not an outcome code at all.
        const codeField = fieldByMeaning(fields, "outcome_code");
        const descriptionField = fieldByMeaning(fields, "course_outcome") ?? fieldByMeaning(fields, "course_outcomes");
        const existingOutcomes = Array.isArray(baseline[group.targetSection])
          ? baseline[group.targetSection]
          : [];
        const additions = Array.isArray(group.changes)
          ? group.changes
          : Array.isArray(group.changes?.newOutcomes)
            ? group.changes.newOutcomes
            : [];
        const coCheck = validateCourseOutcomesDelta({
          newOutcomes: additions,
          existingOutcomes,
          minimumAdditions: group.minimumAdditions,
          codeField,
          descriptionField,
        });
        if (!coCheck.valid) errors.push(...coCheck.errors);
      } else if (role === "rubric") {
        const rbCheck = validateRubricDelta({
          changes: group.changes,
          minimumAdditions: group.minimumAdditions,
        });
        if (!rbCheck.valid) errors.push(...rbCheck.errors);
      } else if (role === "references") {
        const existingRefs = baseline[group.targetSection] || "";
        const additions = Array.isArray(group.changes)
          ? group.changes
          : group.changes?.citations ?? group.changes;
        const rfCheck = validateReferencesDelta({
          newReferences: additions,
          existingReferences: existingRefs,
          minimumAdditions: group.minimumAdditions,
        });
        if (!rfCheck.valid) errors.push(...rfCheck.errors);
      }
    }

    try {
      const { updatedContents } = applyGroupToContents({
        contents: candidateContents,
        group,
        structure,
      });
      candidateContents = updatedContents;
    } catch (mergeErr) {
      errors.push(
        `Group "${group.id}" could not be applied to the saved content: ${mergeErr?.message ?? "unsupported structure"}.`,
      );
    }
  }

  // Preservation invariants run against the FINAL candidate (after ALL
  // transformations). Atomic mixed groups share one authorized section
  // union — sibling group targets are not unauthorized changes.
  if (errors.length === 0 && options.checkPreservation !== false) {
    for (const group of groups) {
      const presCheck = verifyPreservationInvariants({
        baselineContents: baseline,
        candidateContents,
        operation: group.operation,
        targetSection: group.targetSection,
        targetSections: [...authorizedUnion],
        group,
        structure,
      });
      if (!presCheck.preserved) errors.push(...presCheck.violations);
    }
  }

  return { valid: errors.length === 0, errors: [...new Set(errors)], candidateContents };
}

// ---------------------------------------------------------------------------
// Durable storage (mandatory for apply/replay). In-memory entries are a work
// cache for generation only — never an apply fallback.
// ---------------------------------------------------------------------------

function toRecord(proposal) {
  const record = {
    id: proposal.proposalId,
    syllabusId: proposal.syllabusId,
    actorId: proposal.actorId,
    requestId: proposal.requestId ?? null,
    contractVersion: proposal.contractVersion ?? 2,
    status: proposal.status ?? "PROPOSED",
    promptVersion: proposal.promptVersion ?? null,
    model: proposal.model ?? null,
    baseUpdatedAt: new Date(proposal.baseUpdatedAt),
    standardsRevision: proposal.standardsRevision ?? null,
    templateHash: proposal.templateHash ?? null,
    courseHash: proposal.courseHash ?? null,
    contextHash: proposal.contextHash ?? null,
    groups: JSON.parse(JSON.stringify(proposal.groups ?? [])),
    expiresAt: new Date(proposal.expiresAt),
  };
  if (proposal.appliedGroupIds !== undefined) record.appliedGroupIds = proposal.appliedGroupIds;
  if (proposal.receipt !== undefined) record.receipt = proposal.receipt;
  return record;
}

// A partially fulfilled request carries its follow-up question on the group
// metadata that IS persisted inside the `groups` JSON. `createProposal` also
// holds it in memory as `proposal.clarification`, but that field has no column
// of its own. Deriving it here keeps the two surfaces identical after a reload
// (fetchPendingProposals -> fromRecord) without a schema migration or a write.
// The shape is a closed enum owned by the shared schema (handoff §39). Derive
// the hydration validator from that single source of truth so the server, the
// client and the schema cannot drift; validate before handing stored JSON to a
// renderer rather than trusting arbitrary persisted data.
const CLARIFICATION_OPTIONS = Object.freeze(ClarificationOptionSchema.options);

// §151 — target-scoped override contract. A target is a (week row, selected
// book ids) pair already judged by the proposal's own evidence review. It is
// never derived from the request, so a caller cannot widen the gate by naming
// another week, another book, or "all weeks".
function sameBookIds(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  const ids = new Set(left);
  return ids.size === right.length && right.every(id => ids.has(id));
}

function normalizeOverrideTargets(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(target => target && typeof target === "object" &&
    Number.isInteger(target.rowIndex) && target.rowIndex >= 0 &&
    Array.isArray(target.bookIds) && target.bookIds.length > 0 &&
    target.bookIds.every(id => typeof id === "string" && id))
    .slice(0, 12)
    .map(({ rowIndex, week, bookIds, titles }) => ({
      rowIndex,
      week: typeof week === "string" ? week : "",
      bookIds: [...bookIds],
      titles: titles && typeof titles === "object" && !Array.isArray(titles)
        ? Object.fromEntries(Object.entries(titles).filter(([id, title]) => typeof id === "string" && typeof title === "string"))
        : {},
    }));
}

function normalizeOverrideAnswers(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(answer => answer && typeof answer === "object" &&
    Number.isInteger(answer.rowIndex) && answer.rowIndex >= 0 &&
    Array.isArray(answer.bookIds) && answer.bookIds.every(id => typeof id === "string" && id) &&
    CLARIFICATION_OPTIONS.includes(answer.option))
    .slice(0, 12)
    .map(({ rowIndex, bookIds, option, resolvedAt }) => ({ rowIndex, bookIds: [...bookIds], option,
      resolvedAt: typeof resolvedAt === "string" ? resolvedAt : null }));
}

function clarificationFromGroups(groups) {
  if (!Array.isArray(groups)) return undefined;
  // §152 P3 — a per-week target question is more specific than a set-level
  // question and must survive a reload even when a prior group carries the
  // set-level question first. Keep today's first-valid order as the fallback.
  let fallbackQuestion;
  for (const group of groups) {
    const question = group?.metadata?.clarification;
    if (!question || typeof question !== "object") continue;
    // An answered question is not a question any more. The instructor's
    // "exclude" answer is persisted on this same metadata (handoff §39), so a
    // reload must not resurrect a card they already dismissed.
    if (question.resolved === true) continue;
    if (question.kind !== "unsupported_selection") continue;
    if (question.reason !== "requested_addition_count_unmet") continue;
    if (!Array.isArray(question.bookIds) || !question.bookIds.length || !question.bookIds.every(id => typeof id === "string" && id)) continue;
    if (!Array.isArray(question.supportedBookIds) || !question.supportedBookIds.every(id => typeof id === "string" && id)) continue;
    if (!Array.isArray(question.options) || !question.options.length || !question.options.every(option => CLARIFICATION_OPTIONS.includes(option))) continue;
    const titles = question.titles && typeof question.titles === "object" && !Array.isArray(question.titles)
      ? Object.fromEntries(Object.entries(question.titles).filter(([id, title]) => typeof id === "string" && typeof title === "string"))
      : undefined;
    const lines = Array.isArray(question.lines) && question.lines.every(line => typeof line === "string")
      ? question.lines
      : undefined;
    // §74 — the deterministic refusal reasons are part of the stored group
    // metadata; keep them on reload so a zero match is auditable without a
    // replay. A malformed entry is dropped rather than trusted.
    const gateDiagnostics = Array.isArray(question.gateDiagnostics)
      ? question.gateDiagnostics.filter(entry => entry && typeof entry === "object" &&
        ["bookId", "basis", "reason"].every(key => typeof entry[key] === "string" && entry[key]))
        .slice(0, 12).map(({ bookId, basis, reason }) => ({ bookId, basis, reason }))
      : [];
    const normalized = {
      kind: "unsupported_selection",
      bookIds: [...question.bookIds],
      supportedBookIds: [...question.supportedBookIds],
      reason: "requested_addition_count_unmet",
      options: [...question.options],
      ...(titles ? { titles } : {}),
      ...(lines ? { lines } : {}),
      ...(gateDiagnostics.length ? { gateDiagnostics } : {}),
      // §79 — keep the selection source on reload: a no-instructor-selection
      // question names model candidates and must not be rendered as "selected".
      ...(question.selectionSource === "candidate" || question.noInstructorSelection === true
        ? { selectionSource: "candidate", noInstructorSelection: true } : {}),
      ...(() => {
        const targets = normalizeOverrideTargets(question.targets);
        const answers = normalizeOverrideAnswers(question.answers);
        return {
          ...(targets.length ? { targets } : {}),
          ...(answers.length ? { answers } : {}),
        };
      })(),
    };
    if (normalized.targets?.length) return normalized;
    fallbackQuestion ??= normalized;
  }
  return fallbackQuestion;
}

function fromRecord(record) {
  if (!record) return null;
  const groupsValue = typeof record.groups === "string" ? JSON.parse(record.groups) : record.groups;
  const receiptValue = typeof record.receipt === "string" && record.receipt ? JSON.parse(record.receipt) : record.receipt;
  const appliedValue = typeof record.appliedGroupIds === "string" && record.appliedGroupIds
    ? JSON.parse(record.appliedGroupIds)
    : record.appliedGroupIds;
  return {
    proposalId: record.id,
    syllabusId: record.syllabusId,
    actorId: record.actorId,
    requestId: record.requestId ?? undefined,
    contractVersion: record.contractVersion ?? 2,
    status: record.status,
    promptVersion: record.promptVersion ?? undefined,
    model: record.model ?? undefined,
    baseUpdatedAt: record.baseUpdatedAt instanceof Date
      ? record.baseUpdatedAt.toISOString()
      : record.baseUpdatedAt,
    standardsRevision: record.standardsRevision ?? undefined,
    templateHash: record.templateHash ?? undefined,
    courseHash: record.courseHash ?? undefined,
    contextHash: record.contextHash ?? undefined,
    groups: Array.isArray(groupsValue) ? groupsValue : [],
    clarification: clarificationFromGroups(groupsValue),
    appliedGroupIds: appliedValue ?? undefined,
    receipt: receiptValue ?? undefined,
    expiresAt: record.expiresAt instanceof Date
      ? record.expiresAt.toISOString()
      : record.expiresAt,
    createdAt: record.createdAt instanceof Date
      ? record.createdAt.toISOString()
      : record.createdAt,
    requiresClarification: false,
    clarificationPrompt: null,
  };
}

/**
 * A stored requestId may only replay THE request it was created for. The
 * caller's actor and syllabus are checked first, so one instructor can never
 * read back another's proposal; the identity hash then decides between a
 * genuine replay and a reused key.
 */
function matchStoredProposal(stored, proposal) {
  if (!stored) return null;
  if (
    stored.syllabusId !== proposal.syllabusId ||
    stored.actorId !== proposal.actorId
  ) {
    throw new AppError(
      "This request id has already been used for another AI update.",
      409,
    );
  }
  if (stored.contextHash !== proposal.contextHash) {
    throw new AppError(
      "This request id has already been used for a different AI update. Use a new request id to generate again.",
      409,
    );
  }
  return stored;
}

async function persistProposal(proposal, { signal } = {}) {
  signal?.throwIfAborted();
  if (!proposal?.proposalId) {
    throw new AppError("Cannot persist an unnamed proposal.", 500);
  }
  if (!Array.isArray(proposal.groups) || proposal.groups.length === 0) {
    return proposal;
  }
  if (proposal.requestId) {
    const existing = await findProposalByRequestId(proposal.requestId);
    const replay = matchStoredProposal(existing, proposal);
    if (replay) return replay;
  }
  try {
    signal?.throwIfAborted();
    if (signal) {
      await prisma.$transaction(async tx => {
        signal.throwIfAborted();
        await tx.syllabusAiUpdate.create({ data: toRecord(proposal) });
        // A deadline during the write must roll it back, not publish late work.
        signal.throwIfAborted();
      });
    } else {
      await prisma.syllabusAiUpdate.create({ data: toRecord(proposal) });
    }
  } catch (err) {
    signal?.throwIfAborted();
    if (err?.code === "P2002" && proposal.requestId) {
      const existing = await findProposalByRequestId(proposal.requestId);
      const replay = matchStoredProposal(existing, proposal);
      if (replay) return replay;
    }
    throw new AppError(
      "The AI update proposal could not be stored durably; applying it would not be safe. Please retry generation.",
      503,
    );
  }
  return proposal;
}

async function findProposalByRequestId(requestId) {
  if (!requestId) return null;
  const record = await prisma.syllabusAiUpdate.findUnique({ where: { requestId } });
  return fromRecord(record);
}

async function markProposalApplied({ proposalId, appliedGroupIds, receipt }) {
  const updated = await prisma.syllabusAiUpdate.update({
    where: { id: proposalId },
    data: { status: "APPLIED", appliedGroupIds, receipt },
  });
  const proposal = fromRecord(updated);
  if (proposal) proposalsMemoryStore.set(proposal.proposalId, proposal);
  return proposal;
}

/**
 * A retry after the client stopped polling supersedes an older, still-running
 * job for the same draft. The old job is left to finish server-side (job
 * survival is intentional), but its proposal must not become a second
 * user-visible PROPOSED entry. SUPERSEDED keeps the payload auditable while
 * excluding it from the pending-proposal query, which only selects PROPOSED.
 */
async function demoteProposalToSuperseded(proposalId) {
  if (!proposalId) return null;
  let updated;
  try {
    updated = await prisma.syllabusAiUpdate.update({
      where: { id: proposalId },
      data: { status: "SUPERSEDED" },
    });
  } catch (error) {
    if (error?.code === "P2025") return null; // already gone / never persisted
    throw error;
  }
  const memory = proposalsMemoryStore.get(proposalId);
  if (memory) proposalsMemoryStore.set(proposalId, { ...memory, status: "SUPERSEDED" });
  const proposal = fromRecord(updated);
  if (proposal) proposalsMemoryStore.set(proposal.proposalId, proposal);
  return proposal;
}

/**
 * Record the instructor's answer to a partial-fulfillment question on the
 * proposal's durable group metadata. "exclude" needs no new delta (the proposal
 * already leaves the book out); "move_to_additional" and "include_anyway" are
 * ALSO persisted here as an acknowledgement before their NEW guarded request
 * starts (handoff §49). The answer is validated against the shared enum and
 * against the options actually offered on the question, so a caller cannot
 * invent an option or answer a question that never offered it. A new generation
 * creates a new proposal with fresh group metadata, so its question is
 * unanswered by construction.
 */
async function resolveProposalClarification({ syllabusId, proposalId, actorId, option = "exclude", target = null }) {
  if (!proposalId) throw new AppError("Missing proposal id.", 400);
  const parsedOption = ClarificationOptionSchema.safeParse(option);
  if (!parsedOption.success) {
    const error = new AppError(`Unknown clarification option "${String(option)}".`, 400);
    error.data = { reasonCode: "UNKNOWN_CLARIFICATION_OPTION", option };
    throw error;
  }
  const resolvedOption = parsedOption.data;
  const where = { id: proposalId };
  if (syllabusId) where.syllabusId = syllabusId;
  const existing = await prisma.syllabusAiUpdate.findUnique({ where: { id: proposalId } });
  if (!existing || (syllabusId && existing.syllabusId !== syllabusId)) {
    throw new AppError("AI update proposal not found.", 404);
  }
  if (actorId && existing.actorId !== actorId) {
    throw new AppError("You cannot answer this proposal's question.", 403);
  }
  const groups = typeof existing.groups === "string" ? JSON.parse(existing.groups) : existing.groups;
  if (!Array.isArray(groups)) throw new AppError("Malformed AI update proposal.", 500);
  let answered = false;
  let targetAnswered = false;
  const normalizedTarget = target ? normalizeOverrideTargets([target])[0] : null;
  if (target && !normalizedTarget) {
    const error = new AppError("That override target is not a valid answered target.", 400);
    error.data = { reasonCode: "OVERRIDE_OUT_OF_SCOPE" };
    throw error;
  }
  const nextGroups = groups.map(group => {
    const question = group?.metadata?.clarification;
    if (!question || question.resolved === true) return group;
    if (Array.isArray(question.options) && !question.options.includes(resolvedOption)) {
      const error = new AppError(`That answer was not offered by this question.`, 400);
      error.data = { reasonCode: "CLARIFICATION_OPTION_NOT_OFFERED", option: resolvedOption, options: question.options };
      throw error;
    }
    // §151 — a per-target answer is recorded on the SAME consolidated question.
    // The question stays pending for the other weeks, and only the exact named
    // (row, books) pair can later lift the evidence gate.
    if (normalizedTarget) {
      const targets = normalizeOverrideTargets(question.targets);
      const match = targets.find(item => item.rowIndex === normalizedTarget.rowIndex &&
        sameBookIds(item.bookIds, normalizedTarget.bookIds));
      if (!match) return group;
      const answers = normalizeOverrideAnswers(question.answers)
        .filter(item => !(item.rowIndex === normalizedTarget.rowIndex && sameBookIds(item.bookIds, normalizedTarget.bookIds)));
      answers.push({ rowIndex: match.rowIndex, bookIds: [...match.bookIds], option: resolvedOption, resolvedAt: new Date().toISOString() });
      answered = true;
      targetAnswered = true;
      return { ...group, metadata: { ...group.metadata, clarification: { ...question, targets, answers } } };
    }
    answered = true;
    return {
      ...group,
      metadata: {
        ...group.metadata,
        clarification: {
          ...question,
          resolved: true,
          resolvedOption,
          resolvedAt: new Date().toISOString(),
        },
      },
    };
  });
  if (normalizedTarget && !targetAnswered) {
    const error = new AppError("That target was not offered by this proposal's question.", 400);
    error.data = { reasonCode: "OVERRIDE_OUT_OF_SCOPE" };
    throw error;
  }
  if (answered) {
    await prisma.syllabusAiUpdate.update({
      where,
      data: { groups: JSON.parse(JSON.stringify(nextGroups)) },
    });
  }
  // Keep the in-memory review surface in step with the durable write so the
  // answer holds even before a reload.
  const memory = proposalsMemoryStore.get(proposalId);
  if (memory) {
    memory.groups = nextGroups;
    memory.clarification = targetAnswered ? clarificationFromGroups(nextGroups) : undefined;
    proposalsMemoryStore.set(proposalId, memory);
  }
  return { proposalId, resolved: !targetAnswered, ...(targetAnswered ? { targetResolved: true } : {}) };
}

/**
 * Raw (unfiltered) clarification of the newest PROPOSED proposal of a syllabus.
 * `fromRecord` deliberately hides answered questions from the UI, so the
 * `include_anyway` validation must read the persisted group metadata directly:
 * the override payload is legal ONLY while the answered question is still the
 * current pending proposal of THIS draft and THIS instructor.
 *
 * @returns {{proposalId: string, bookIds: string[], resolved: boolean,
 *   resolvedOption: string|null, options: string[], targets: object[], answers: object[]}|null}
 */
async function getPendingClarificationForSyllabus({ syllabusId, actorId }) {
  if (!syllabusId) return null;
  const records = await prisma.syllabusAiUpdate.findMany({
    where: { syllabusId, status: "PROPOSED", ...(actorId ? { actorId } : {}) },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  for (const record of records) {
    const groups = typeof record.groups === "string" ? JSON.parse(record.groups) : record.groups;
    if (!Array.isArray(groups)) continue;
    for (const group of groups) {
      const question = group?.metadata?.clarification;
      if (!question || question.kind !== "unsupported_selection" || question.reason !== "requested_addition_count_unmet") continue;
      if (!Array.isArray(question.bookIds) || !question.bookIds.length || !question.bookIds.every(id => typeof id === "string" && id)) continue;
      return {
        proposalId: record.id,
        bookIds: [...question.bookIds],
        resolved: question.resolved === true,
        resolvedOption: question.resolvedOption ?? null,
        options: Array.isArray(question.options) ? [...question.options] : [],
        // §151 — raw persisted targets/answers, never the UI-filtered shape.
        // The override validator matches the request against these exactly.
        targets: normalizeOverrideTargets(question.targets),
        answers: normalizeOverrideAnswers(question.answers),
      };
    }
  }
  return null;
}

module.exports = {
  hashSectionContent,
  hashSectionContentVariants,
  loopEntryFor,
  PROPOSAL_TTL_MS,
  createProposal,
  getProposal,
  saveProposal,
  isProposalExpired,
  unexpiredProposals,
  validateProposal,
  authorizationMismatches,
  deriveSectionConstraints,
  dependencySectionsFor,
  sectionRoleWithFallback,
  templateIdentity,
  courseIdentity,
  requestIdentity,
  computeHash,
  matchStoredProposal,
  persistProposal,
  findProposalByRequestId,
  fromRecord,
  toRecord,
  markProposalApplied,
  demoteProposalToSuperseded,
  resolveProposalClarification,
  getPendingClarificationForSyllabus,
  // Exposed as a test seam: target-question precedence over a set-level
  // question is pure hydration order and must be regression-testable.
  clarificationFromGroups,
};
