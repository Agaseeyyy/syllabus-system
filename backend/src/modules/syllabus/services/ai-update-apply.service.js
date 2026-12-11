"use strict";

const { AppError } = require("../../../shared/utils/AppError");
const { prisma } = require("../../../shared/lib/db");
const syllabusLockService = require("./syllabus-lock.service");
const { validateTemplateData } = require("../../templates");
const { assertSyllabusEditor } = require("../syllabus.service");
const { resolveSyllabusStandards } = require("./standards.service");
const aiModule = require("../../ai");
const { carryForwardSpans } = require("../../annotations");
const { proposalService, deltaMerger } = aiModule;
const { hashValue, verifyPreservationInvariants } = aiModule.deltaValidator;
const { reviewGroupFields } = require("./ai-update-field-review");

// Serializable-conflict retries: re-read preconditions, never regenerate.
const MAX_SERIALIZATION_RETRIES = 2;

function isSerializationConflict(err) {
  const text = `${err?.code ?? ""} ${err?.message ?? ""}`;
  return /P2034|serialize|deadlock/i.test(text);
}

function iso(value) {
  if (!value) return undefined;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

// The AI module owns the pure selected-state contract. Invalid new citations
// must block apply, not merely lose their evidence badge while text is saved.
const materializeReferenceMappings = aiModule.materializeCitationState;

function verifyBaselines({ groups, currentContents, structure }) {
  const stale = [];
  for (const group of groups) {
    const baseline = group.baseline;
    if (!baseline) continue;
    // Same projection the proposal used: the declared columns of that section.
    const fingerprint = (key, value) => (baseline.hashVersion === 2
      ? proposalService.hashSectionContent(value, proposalService.loopEntryFor(structure, key))
      : hashValue(value));
    if (
      baseline.targetHash != null &&
      fingerprint(group.targetSection, currentContents?.[group.targetSection]) !== baseline.targetHash
    ) {
      stale.push(group.targetSection);
    }
    for (const [dep, hash] of Object.entries(baseline.dependencyHashes ?? {})) {
      if (hash == null) continue;
      // Dependencies are read-only context, not the section being edited. The
      // standards resolver's grading-criteria normalization can add a cosmetic
      // parenthesis run on each pass, so generation and apply may fingerprint
      // the same logical content after a different number of passes. Compare
      // against every reachable normalization pass; a real edit to the
      // dependency is present in all of them and still conflicts. Target drift
      // above stays strict — it is the section the instructor asked to change.
      const candidates = baseline.hashVersion === 2
        ? proposalService.hashSectionContentVariants(
            currentContents?.[dep], proposalService.loopEntryFor(structure, dep))
        : [hashValue(currentContents?.[dep])];
      if (!candidates.includes(hash)) {
        stale.push(dep);
      }
    }
  }
  return [...new Set(stale)];
}

// The persisted revision only. What the draft must match right now is the live
// resolution, which resolveSyllabusStandards checks inside this transaction.
function revisionOf(syllabus) {
  return syllabus?.standardsSnapshot?.revision ?? null;
}

/**
 * The receipt that answers this exact selection: the recorded receipt for the
 * set when it is stored in the proposal's history, otherwise the cumulative
 * receipt. A replay therefore reports what was actually applied, not a later
 * acceptance of different groups.
 */
function receiptForSelection(proposal, requestedIds) {
  const receipt = proposal.receipt ?? null;
  const history = Array.isArray(receipt?.receipts) ? receipt.receipts : [];
  const wanted = [...requestedIds].sort().join("|");
  const exact = history.find((entry) => [...(entry.appliedGroupIds ?? [])].sort().join("|") === wanted);
  if (exact) return { ...receipt, ...exact, receipts: history };
  return receipt;
}

/**
 * Targeted edits share state when either writes the other's target or read
 * dependency. Shared reads alone do not conflict.
 */
function sharesStateWith(a, b, structure) {
  if (a.targetSection === b.targetSection) return true;
  // Full-draft sections are reviewed separately; their generated context is
  // revalidated after each acceptance below.
  if (a.metadata?.freshGeneration && b.metadata?.freshGeneration) return false;
  const sectionsOf = (group) => {
    const sections = new Set([group.targetSection]);
    for (const dep of Object.keys(group.baseline?.dependencyHashes ?? {})) sections.add(dep);
    for (const dep of proposalService.dependencySectionsFor(group.targetSection, structure)) {
      sections.add(dep);
    }
    return sections;
  };
  return sectionsOf(a).has(b.targetSection) || sectionsOf(b).has(a.targetSection);
}

async function applyWithinTransaction({ tx, syllabusId, proposalId, groupIds, rejectedGroupIds = [], fieldDecisions, user }) {
  const syllabus = await tx.syllabus.findUnique({
    where: { id: syllabusId },
    include: {
      template: true,
      instructors: { select: { id: true, name: true } },
      courses: { select: { courseCode: true, title: true } },
    },
  });
  if (!syllabus) throw new AppError("Syllabus not found.", 404);

  // Existing authorization semantics first (CC04, CC06): the same rules a
  // manual draft save enforces, read through this transaction.
  await assertSyllabusEditor(syllabus, user, tx);
  if (syllabus.archived || !["DRAFT", "REVISION"].includes(syllabus.status)) {
    throw new AppError("AI updates can only be applied to editable drafts.", 400);
  }
  if (syllabus.editLockUserId && syllabus.editLockUserId !== user.id) {
    const lockExpires = syllabus.editLockExpiresAt
      ? new Date(syllabus.editLockExpiresAt).getTime()
      : 0;
    if (lockExpires > Date.now()) {
      throw new AppError(
        `Syllabus is currently locked by ${syllabus.editLockUserName || "another user"}.`,
        423,
      );
    }
  }

  // Durable, actor- and syllabus-bound proposal. The memory store is a
  // generation work cache, never an apply fallback.
  const record = await tx.syllabusAiUpdate.findUnique({ where: { id: proposalId } });
  if (!record || record.syllabusId !== syllabusId) {
    throw new AppError("Proposal not found.", 404);
  }
  // Exact actor binding for every role: a proposal is another person's
  // generated content, and no delegation policy lets one instructor accept
  // another's.
  if (record.actorId !== user.id) {
    throw new AppError("Not authorized: this proposal belongs to another user.", 403);
  }

  const proposal = proposalService.fromRecord(record);
  const allGroups = proposal.groups ?? [];
  const knownIds = allGroups.map((g) => g.id);
  const rejectedIds = new Set(allGroups.filter(group => group.metadata?.reviewDecision === "reject").map(group => group.id));
  if (new Set(rejectedGroupIds).size !== rejectedGroupIds.length || rejectedGroupIds.some(id => !knownIds.includes(id))) {
    throw new AppError("Select unique saved proposal groups to reject.", 400);
  }
  for (const id of rejectedGroupIds) rejectedIds.add(id);
  const requestedIds = Array.isArray(groupIds) && groupIds.length > 0 ? groupIds : knownIds.filter(id => !rejectedIds.has(id));
  if (!requestedIds.length || requestedIds.some(id => rejectedIds.has(id))) {
    throw new AppError("Rejected proposal groups cannot also be accepted.", 400);
  }

  // A schedule-fit proposal (hashed plan + outline entries, plannerVersion)
  // is one decision: the plan and its outline must not be accepted separately,
  // or the week coverage/CARE alignment they were fitted together would split.
  // A reprojection bundle (bare sectionKey entries, no hashes) is derived sync
  // metadata only: a clarification-chosen subset (e.g. "Learning Plan only")
  // applies on its own, leaving the projected outline for a later decision.
  const isScheduleFitGroup = (group) => group.metadata?.plannerVersion != null
    || (group.metadata?.scheduleBundle ?? []).some(entry => entry?.baselineValueHash);
  const bundleSections = new Set();
  for (const group of allGroups) {
    if (!isScheduleFitGroup(group)) continue;
    for (const entry of group.metadata?.scheduleBundle ?? []) bundleSections.add(entry.sectionKey);
  }
  const bundleGroupIds = allGroups.filter(group => bundleSections.has(group.targetSection)).map(group => group.id);
  if (bundleGroupIds.length > 1) {
    const acceptedBundleIds = bundleGroupIds.filter(id => requestedIds.includes(id));
    const pendingBundleIds = bundleGroupIds.filter(id => !requestedIds.includes(id) && !rejectedIds.has(id));
    const rejectedBundleIds = bundleGroupIds.filter(id => rejectedIds.has(id));
    if (acceptedBundleIds.length > 0 && (pendingBundleIds.length > 0 || rejectedBundleIds.length > 0)) {
      throw new AppError("The schedule and its course outline must be accepted together.", 400);
    }
  }
  if (fieldDecisions && (!groupIds?.length || requestedIds.some(id => !fieldDecisions.some(decision => decision.groupId === id)))) {
    throw new AppError("Select the proposal groups for these field decisions explicitly.", 400);
  }
  if (fieldDecisions?.some(decision => !requestedIds.includes(decision.groupId))) {
    throw new AppError("Field decisions must belong to the selected proposal groups.", 400);
  }

  // Selection is validated, never silently narrowed: an unknown or repeated id
  // means the caller and the proposal disagree about what is being accepted.
  const unknownIds = requestedIds.filter((id) => !knownIds.includes(id));
  if (unknownIds.length > 0) {
    throw new AppError(
      `Unknown group id(s): ${unknownIds.join(", ")}. Regenerate the suggestion before accepting.`,
      400,
    );
  }
  const duplicateIds = requestedIds.filter((id, index) => requestedIds.indexOf(id) !== index);
  if (duplicateIds.length > 0) {
    throw new AppError(
      `Group id(s) listed more than once: ${[...new Set(duplicateIds)].join(", ")}.`,
      400,
    );
  }
  for (const decision of fieldDecisions ?? []) {
    const group = allGroups.find(entry => entry.id === decision.groupId);
    const reviewed = group?.metadata?.fieldReview?.[JSON.stringify([decision.rowIndex, decision.field])];
    if (reviewed && reviewed !== decision.decision) {
      throw new AppError("This field has already been reviewed. Generate a new suggestion to change it.", 409);
    }
  }

  // Applied groups accumulate across receipts: a second acceptance of the
  // remaining groups continues this proposal instead of replaying the first
  // answer, and replaying an already-applied set adds nothing.
  const alreadyApplied = new Set(
    Array.isArray(proposal.appliedGroupIds) && proposal.appliedGroupIds.length > 0
      ? proposal.appliedGroupIds
      : proposal.status === "APPLIED"
        ? knownIds
        : [],
  );
  if (rejectedGroupIds.some(id => alreadyApplied.has(id))) {
    throw new AppError("An applied proposal group cannot be rejected.", 409);
  }

  // Replay BEFORE expiry handling: applied receipts survive past expiresAt
  // and a repeated submit must add nothing (RT02).
  if (requestedIds.every((id) => alreadyApplied.has(id))) {
    const receipt = receiptForSelection(proposal, requestedIds);
    return {
      response: {
        message: "AI update already applied.",
        syllabusId: syllabus.id,
        updatedAt: iso(syllabus.updatedAt),
        standardsRevision: revisionOf(syllabus),
        contents: syllabus.contents,
        diffSummary: receipt?.diffSummary ?? {},
        receipt,
      },
    };
  }

  if (proposal.status === "REJECTED") {
    throw new AppError("This proposal was rejected and cannot be applied.", 422);
  }
  if (proposalService.isProposalExpired(proposal)) {
    throw new AppError("Proposal has expired. Please generate a new suggestion.", 410);
  }
  if (proposal.requiresClarification) {
    throw new AppError(
      proposal.clarificationPrompt ?? "The instruction requires clarification before it can be applied.",
      422,
    );
  }

  const pendingIds = requestedIds.filter((id) => !alreadyApplied.has(id));
  let pendingGroups = allGroups.filter((g) => pendingIds.includes(g.id));

  // Dependent groups are atomic. Two groups that write the same section, or
  // whose fingerprints cover each other's section, were validated against the
  // same bytes: accepting one alone leaves the other permanently stale.
  const leftBehind = allGroups.filter(
    (g) => !pendingIds.includes(g.id) && !alreadyApplied.has(g.id) && !rejectedIds.has(g.id),
  );
  // A reprojection group (metadata.reprojectedFrom = its source section(s),
  // derived by the producer from the actual plan loop — a key or key list,
  // never assumed to be the literal "learning_plan") is separable from a
  // source group alone: applying the chosen Learning Plan group makes the
  // derived outline group stale, which its own fingerprint check will refuse
  // later — the user's explicit subset choice wins over derived sync. Every
  // other dependent pair stays atomic.
  const reprojectionSources = (group) => {
    const value = group.metadata?.reprojectedFrom;
    return Array.isArray(value) ? value : value ? [value] : [];
  };
  const blocked = leftBehind.filter((g) =>
    pendingGroups.some((pending) =>
      sharesStateWith(pending, g, syllabus.template?.structure)
      && !reprojectionSources(g).includes(pending.targetSection),
    ),
  );
  if (blocked.length > 0) {
    // Rejecting cells changes the review record, not the section a dependent
    // proposal fingerprints. Actual writes still require atomic acceptance.
    if (!fieldDecisions?.length) {
      throw new AppError(
        `Groups ${blocked.map((g) => `"${g.id}"`).join(", ")} target content this selection also changes; accept them together.`,
        400,
      );
    }
  }

  // Compared only when both sides resolve: an absent structure/course record
  // is missing data, not a change, and must not false-409 the apply.
  const currentTemplateHash = proposalService.computeHash(
    proposalService.templateIdentity(syllabus.template?.structure),
  );
  if (
    proposal.templateHash &&
    currentTemplateHash &&
    proposal.templateHash !== currentTemplateHash
  ) {
    throw new AppError(
      "The syllabus template changed after this proposal was generated. Refresh the draft.",
      409,
    );
  }
  const currentCourseHash = proposalService.computeHash(
    proposalService.courseIdentity(syllabus.courses ?? { courseId: syllabus.courseId }),
  );
  if (
    proposal.courseHash &&
    currentCourseHash &&
    proposal.courseHash !== currentCourseHash
  ) {
    throw new AppError(
      "The course record changed after this proposal was generated. Refresh the draft.",
      409,
    );
  }

  // Current authoritative standards, resolved inside this transaction: managed
  // values are re-applied from the live program settings (and a revision drift
  // throws here), so both sides of every comparison below are the bytes the
  // instructor would actually save.
  let standardsBaseline;
  try {
    standardsBaseline = await resolveSyllabusStandards(syllabus, {
      client: tx,
      contents: syllabus.contents ?? {},
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      "Program standards changed. Refresh the draft before applying update.",
      409,
    );
  }
  const baselineContents = standardsBaseline.contents ?? {};
  const currentRevision = standardsBaseline.snapshot?.revision ?? revisionOf(syllabus);
  if (proposal.standardsRevision && currentRevision && proposal.standardsRevision !== currentRevision) {
    throw new AppError("Program standards changed. Refresh the draft before applying update.", 409);
  }

  // Checked target/dependency fingerprints against the CURRENT content.
  // Unrelated edits (CC02) stay allowed; target or dependency edits (CC01,
  // CC03) conflict and are never rebased onto indexes.
  const staleSections = verifyBaselines({
    groups: pendingGroups,
    currentContents: baselineContents,
    structure: syllabus.template?.structure,
  });
  if (staleSections.length > 0) {
    throw new AppError(
      `Target section or dependent content (${staleSections.join(", ")}) was modified after this suggestion was generated. Please refresh and review.`,
      409,
    );
  }

  const fieldReviews = new Map();
  for (const group of pendingGroups) {
    const decisions = fieldDecisions?.filter(decision => decision.groupId === group.id);
    if (decisions?.length || group.metadata?.fieldReview) {
      const originalIntegrity = proposalService.validateProposal(
        { requiresClarification: false, groups: [group] }, baselineContents,
        { structure: syllabus.template?.structure },
      );
      if (!originalIntegrity.valid) throw new AppError(`AI proposal is no longer valid: ${originalIntegrity.errors.join(" ")}`, 422);
      fieldReviews.set(group.id, reviewGroupFields({
        group, contents: baselineContents, structure: syllabus.template?.structure,
        decisions: decisions?.length ? decisions : undefined,
        stage: Boolean(fieldDecisions?.length && blocked.length),
      }));
    }
  }
  pendingGroups = pendingGroups.map(group => fieldReviews.get(group.id)?.group ?? group);

  // Existing field locks per target section.
  for (const group of pendingGroups) {
    syllabusLockService.verifyFieldLockForSave({
      syllabusId,
      fieldKey: group.targetSection,
      userId: user.id,
    });
  }

  // Merge deltas into the LATEST contents (preserving unrelated edits).
  const now = new Date();
  const aggregatedDiff = { appliedGroupsCount: pendingGroups.length, sections: {} };
  let mergedContents;
  try {
    mergedContents = structuredClone(baselineContents);
    for (const group of pendingGroups) {
      const { updatedContents, diffSummary } = deltaMerger.applyGroupToContents({
        contents: mergedContents,
        group,
        structure: syllabus.template?.structure,
      });
      mergedContents = updatedContents;
      aggregatedDiff.sections[group.targetSection] = diffSummary;
    }
  } catch (mergeErr) {
    if (mergeErr instanceof AppError) throw mergeErr;
    throw new AppError(
      `AI update rejected: ${mergeErr?.message ?? "unsupported content structure"}`,
      422,
    );
  }

  // Resolve and validate the candidate with today's standards. Authorization
  // below compares the model mutation against the same canonical baseline.
  // Server-generated annotations and metadata are rendering results, not edits
  // requested from the model, and must not broaden its authorized cell set.
  const renderingContents = structuredClone(mergedContents);
  for (const group of pendingGroups) {
    for (const mapping of group.metadata?.sdgMappings ?? []) {
      if (mapping.section !== group.targetSection || !Number.isInteger(mapping.rowIndex)) continue;
      const row = renderingContents[mapping.section]?.[mapping.rowIndex];
      if (!row || row[mapping.field] !== mapping.sourceText) continue;
      row[mapping.field] = mapping.content;
      row._sdgIds = JSON.stringify(mapping.ids);
      row._sdgMapping = mapping.metadata;
    }
  }
  // Resolve the actual selected content before validating citation bindings.
  // Any new citation mismatch must abort the same content/receipt transaction.
  let resolvedCandidate;
  try {
    resolvedCandidate = await resolveSyllabusStandards(syllabus, {
      client: tx,
      contents: renderingContents,
      standardsRevision: proposal.standardsRevision,
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      "Program standards changed. Refresh the draft before applying update.",
      409,
    );
  }
  const candidateContents = resolvedCandidate.contents ?? mergedContents;
  // Remove inherited coverage claims before installing new ones. This also
  // handles topic-only edits and bibliography-only edits in other groups.
  require("../syllabus.service").reconcileReferenceMappings(candidateContents, baselineContents, syllabus.template?.structure);
  const descriptionEntry = syllabus.template?.structure?.variables?.find(entry => entry.binding === "course_description" || entry.semantic?.role === "course_description");
  let contextDescription = descriptionEntry ? candidateContents[descriptionEntry.name] :
    ["description", "courseDescription", "course_description", "overview", "courseoverview"].map(key => candidateContents[key]).find(value => typeof value === "string" && value.trim());
  if (!contextDescription && pendingGroups.some(group => group.metadata?.referenceMapping?.length) && syllabus.programId && syllabus.courseId) {
    const placement = await tx.programCourse.findUnique({ where: { programId_courseId: { programId: syllabus.programId, courseId: syllabus.courseId } }, select: { courseDescription: true } });
    contextDescription = placement?.courseDescription;
  }
  // A declined topic drops its proposed citation (and the bibliography line)
  // atomically. Surface the withdrawals through the existing diffSummary so a
  // partial apply reports what was withheld without changing the response shape.
  const droppedCitations = [];
  // §121 — the accepted groups carry the proposal's own shipped rows. Pass
  // them so apply can tell an internally-stale binding (the proposal's row
  // topic disagrees with its mapping) from a user-edited third text. Only the
  // former joins the decline cascade; the latter still conflicts 409 below.
  const proposalRows = Object.fromEntries(pendingGroups
    .filter(group => Array.isArray(group.changes))
    .map(group => [group.targetSection, group.changes]));
  const citationMappings = materializeReferenceMappings(candidateContents, pendingGroups, syllabus.template?.structure, baselineContents,
    { title: syllabus.courses?.title ?? null, code: syllabus.courses?.courseCode ?? null, description: contextDescription ?? null },
    { dropped: droppedCitations, proposalRows });
  if (droppedCitations.length) aggregatedDiff.droppedCitations = droppedCitations;
  await aiModule.validateCitationCatalog(citationMappings, tx);
  await aiModule.validateBibliographyPolicy(candidateContents, pendingGroups, syllabus.template?.structure, baselineContents, tx);

  const integrity = proposalService.validateProposal(
    { requiresClarification: false, groups: pendingGroups },
    baselineContents,
    { structure: syllabus.template?.structure },
  );
  if (!integrity.valid) {
    throw new AppError(
      `AI update rejected by integrity validation: ${integrity.errors.join(" ")}`,
      422,
    );
  }
  const authorizedUnion = new Set(pendingGroups.map((g) => g.targetSection));
  for (const group of pendingGroups) {
    const preservation = verifyPreservationInvariants({
      baselineContents,
      candidateContents: mergedContents,
      operation: group.operation,
      targetSection: group.targetSection,
      targetSections: [...authorizedUnion],
      group,
      structure: syllabus.template?.structure,
    });
    if (!preservation.preserved) {
      throw new AppError(
        `AI update rejected by integrity validation: ${preservation.violations.join(" ")}`,
        422,
      );
    }
  }
  if (syllabus.template?.structure) {
    validateTemplateData(syllabus.template.structure, candidateContents);
  }

  const completedIds = pendingIds.filter(id => !fieldReviews.has(id) || fieldReviews.get(id).complete);
  const cumulativeApplied = [...alreadyApplied, ...completedIds];
  const priorReceipts = Array.isArray(proposal.receipt?.receipts)
    ? proposal.receipt.receipts
    : [];
  const receipt = {
    proposalId: proposal.proposalId,
    appliedGroupIds: cumulativeApplied,
    rejectedGroupIds: [...rejectedIds],
    appliedAt: now.toISOString(),
    appliedBy: user.name || user.id,
    diffSummary: aggregatedDiff,
    receipts: [
      ...priorReceipts,
      {
        appliedGroupIds: completedIds,
        rejectedGroupIds,
        fieldDecisions: fieldDecisions ?? [],
        appliedAt: now.toISOString(),
        appliedBy: user.name || user.id,
        diffSummary: aggregatedDiff,
      },
    ],
  };
  // Fully applied only when every group of the proposal has been accepted.
  const appliedStatus =
    knownIds.length > 0 && knownIds.every((id) => cumulativeApplied.includes(id) || rejectedIds.has(id))
      ? "APPLIED"
      : "PARTIALLY_APPLIED";

  // Operations rewrites replay onto the baseline and lose span markup around
  // text the rewrite kept. Carry each baseline span forward when its quoted
  // text survives in the candidate (acceptance A1); spans whose text is gone
  // stay dropped. Runs after every integrity/preservation check above, so it
  // can only re-mark text those checks already accepted. Best-effort like the
  // annotation pass itself: a carry failure must never block an apply that
  // integrity already accepted (round-8 regression: a throw here 500s the
  // whole segment/clarification flow and rolls the transaction back).
  if (pendingGroups.some(group => group.operation === "REFINE")) {
    try {
      carryForwardSpans(baselineContents, candidateContents, syllabus.template?.structure);
    } catch (carryErr) {
      console.warn("[ai-update-apply] span carry-forward skipped:", String(carryErr?.message ?? carryErr).slice(0, 200));
    }
  }

  // Atomic conditional write: contents + receipt commit together, or neither
  // does. Errors here are never swallowed — a rejection aborts the
  // transaction so no write and no receipt can exist.
  const writeData = { contents: candidateContents };
  if (resolvedCandidate.snapshot) {
    // Managed fields carry the resolution this apply was validated against, so
    // the stored snapshot never lags the written contents.
    writeData.standardsSnapshot = resolvedCandidate.snapshot;
    writeData.selectedProgramOutcomes = resolvedCandidate.selectedProgramOutcomes;
    writeData.choiceSelections = resolvedCandidate.snapshot.choiceSelections;
  }
  const writeResult = await tx.syllabus.updateMany({
    where: {
      id: syllabusId,
      status: syllabus.status,
      archived: syllabus.archived,
      updatedAt: syllabus.updatedAt,
    },
    data: writeData,
  });
  if (writeResult.count !== 1) {
    throw new AppError(
      "This syllabus changed while applying the update. Refresh the draft before trying again.",
      409,
    );
  }

  const updatedGroups = allGroups.map(group => {
    if (rejectedIds.has(group.id)) return { ...group, metadata: { ...group.metadata, reviewDecision: "reject" } };
    const review = fieldReviews.get(group.id);
    if (!review) {
      if (!group.metadata?.freshGeneration || cumulativeApplied.includes(group.id)) return group;
      // Only rebase changes made by this acceptance, never intervening manual
      // edits. Keep stale groups stale and require the remaining delta to pass
      // integrity validation against the newly accepted draft.
      if (verifyBaselines({ groups: [group], currentContents: baselineContents, structure: syllabus.template?.structure }).length) return group;
      const validation = proposalService.validateProposal({ groups: [group] }, candidateContents,
        { structure: syllabus.template?.structure });
      if (!validation.valid) return group;
      const fingerprint = (key, value) => (group.baseline?.hashVersion === 2
        ? proposalService.hashSectionContent(value, proposalService.loopEntryFor(syllabus.template?.structure, key))
        : hashValue(value));
      return { ...group, baseline: { ...group.baseline,
        dependencyHashes: Object.fromEntries(Object.entries(group.baseline?.dependencyHashes ?? {})
          .map(([key, hash]) => [key, authorizedUnion.has(key) ? fingerprint(key, candidateContents[key]) : hash])) } };
    }
    const updated = { ...review.storedGroup, baseline: { ...group.baseline,
      targetHash: (group.baseline?.hashVersion === 2
        ? proposalService.hashSectionContent(candidateContents[group.targetSection],
          proposalService.loopEntryFor(syllabus.template?.structure, group.targetSection))
        : hashValue(candidateContents[group.targetSection])) } };
    if (updated.authorization?.mode === "document_operations" && !review.complete) {
      const previewGroup = require("../../ai").reviewDocumentOperations({ group: updated }).group;
      updated.metadata = { ...updated.metadata, operations: require("../../ai").operationReviewMetadata(previewGroup, candidateContents[group.targetSection], syllabus.template?.structure) };
    }
    return updated;
  });
  await tx.syllabusAiUpdate.update({
    where: { id: proposal.proposalId },
    data: {
      status: appliedStatus,
      appliedGroupIds: receipt.appliedGroupIds,
      receipt,
      groups: updatedGroups,
    },
  });

  const updatedSyllabus = await tx.syllabus.findUnique({ where: { id: syllabusId } });
  if (!updatedSyllabus) throw new AppError("Syllabus not found.", 404);

  proposal.status = appliedStatus;
  proposal.appliedGroupIds = receipt.appliedGroupIds;
  proposal.receipt = receipt;
  proposal.groups = updatedGroups;
  proposalService.saveProposal(proposal);

  const remainingGroups = proposal.groups.filter(group => !cumulativeApplied.includes(group.id) && !rejectedIds.has(group.id));
  const previewGroups = remainingGroups.map(group => group.authorization?.mode === "document_operations"
    ? require("../../ai").reviewDocumentOperations({ group }).group : group);
  const preview = previewGroups.length ? proposalService.validateProposal({ groups: previewGroups }, candidateContents,
    { structure: syllabus.template?.structure }) : null;

  return {
    response: {
      message:
        appliedStatus === "APPLIED"
          ? "AI update applied successfully"
          : `AI update partially applied: ${pendingIds.join(", ")} accepted.`,
      syllabusId: updatedSyllabus.id,
      updatedAt: iso(updatedSyllabus.updatedAt),
      standardsRevision: revisionOf({
        standardsSnapshot: resolvedCandidate.snapshot ?? syllabus.standardsSnapshot,
      }),
      contents: updatedSyllabus.contents,
      suggestion: preview?.valid ? Object.fromEntries(remainingGroups.map(group => [group.targetSection, preview.candidateContents[group.targetSection]])) : undefined,
      diffSummary: aggregatedDiff,
      receipt,
      proposal: { ...proposal, groups: remainingGroups },
      fieldReviewStaged: [...fieldReviews.values()].some(review => review.staged),
    },
    broadcast: {
      contents: updatedSyllabus.contents,
      updatedAt: updatedSyllabus.updatedAt,
      receipt,
    },
  };
}

async function applyAiUpdate({ syllabusId, proposalId, groupIds, rejectedGroupIds, fieldDecisions, operationDecisions, user }) {
  // One review action can address groups written by both engines: a mixed proposal
  // carries cell choices for the bulk pass and operation ids for the bounded pass.
  // They merge into one list here because each group is reviewed by the reviewer
  // its own authorization mode names, and a decision aimed at the wrong kind of
  // group still fails inside it — so refusing the combination added no safety.
  const submitted = [
    ...(fieldDecisions ?? []),
    ...(operationDecisions ?? []).map(({ groupId, operationId, decision }) => ({ groupId, rowIndex: 0, field: operationId, decision })),
  ];
  if (submitted.length > 0) fieldDecisions = submitted;
  // Authorization precedes every database touch.
  if (!user || !user.id) throw new AppError("Authentication required.", 401);

  let attempt = 0;
  for (;;) {
    try {
      const outcome = await prisma.$transaction(
        async (tx) => applyWithinTransaction({ tx, syllabusId, proposalId, groupIds, rejectedGroupIds, fieldDecisions, user }),
        // Applying a multi-section proposal rewrites the whole contents row and
        // its bookkeeping; the 5 s Prisma default expired mid-commit (5125 ms
        // observed) and the client saw a 500. Serializable isolation stays.
        { isolationLevel: "Serializable", timeout: 30000 },
      );

      // Broadcast only after the transaction committed.
      if (outcome.broadcast) {
        try {
          syllabusLockService.broadcastToSyllabus(syllabusId, "SYLLABUS_SAVED", {
            contents: outcome.broadcast.contents,
            updatedAt: outcome.broadcast.updatedAt,
            updatedBy: user.name || "AI Update",
            receipt: outcome.broadcast.receipt,
          });
        } catch (_) {
          // A dead SSE channel must not roll back a committed update.
        }
      }
      return outcome.response;
    } catch (err) {
      if (isSerializationConflict(err) && attempt < MAX_SERIALIZATION_RETRIES) {
        attempt++;
        continue;
      }
      throw err;
    }
  }
}

async function resolveAiUpdateClarification({ syllabusId, proposalId, user, option, target = null }) {
  if (!user || !user.id) throw new AppError("Authentication required.", 401);
  return proposalService.resolveProposalClarification({
    syllabusId,
    proposalId,
    actorId: user.id,
    option,
    target,
  });
}

module.exports = {
  applyAiUpdate,
  resolveAiUpdateClarification,
  materializeReferenceMappings,
};
