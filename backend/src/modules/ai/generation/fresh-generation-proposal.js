"use strict";

const proposalService = require("./proposal-service");
const { isAiEditableTemplateField, TOPIC_SDG_IDS, TOPIC_SDG_MAPPING } = require("@syllabus-system/shared");
const { AppError } = require("../../../shared/utils/AppError");
const { reviewFromMapping } = require("../references/topic-citation-bindings");
const { enrichSelectionSummary } = require("../references/selection-outcomes");

// Full-generation review uses the same durable baseline and apply path as edits.
async function persistFreshGenerationProposal({ suggestion, structure, currentContents, citationRequest = null, referenceEvidenceByKey = {}, contextReadKeysByKey = {}, selectionSummary = null, priorGroups = [], excludeSections = [], unfulfilledFacets = [], selectionIntent = null, signal, ...context }) {
  signal?.throwIfAborted();
  // Sections another engine owns for this request. Generation scope is derived
  // from the template (a reference-like entry registers everywhere), so the
  // generator can still produce content for them; it is dropped here rather
  // than allowed to collide with the group that owns it.
  const excluded = new Set(excludeSections);
  const groups = [];
  const echoed = [];
  for (const entry of [...(structure?.variables ?? []), ...(structure?.loops ?? [])]) {
    if (!Object.hasOwn(suggestion, entry.name) || excluded.has(entry.name)) continue;
    const isLoop = Array.isArray(entry.fields);
    const fields = isLoop ? entry.fields.filter(field => isAiEditableTemplateField(field, entry)) : [];
    if (isLoop ? fields.length === 0 : !isAiEditableTemplateField(entry)) continue;
    const generated = suggestion[entry.name];
    // The citation binding contract is the single source of truth: server-owned
    // mappings travel in group metadata (apply materializes them as
    // `_referenceMapping`), and the legacy per-row review shape the UI reads
    // is DERIVED from the mapping, never written separately (plan §G–H).
    const referenceMapping = isLoop && Array.isArray(generated)
      ? generated.flatMap((row, rowIndex) => row.referenceMapping ? [{ rowIndex, ...row.referenceMapping }] : [])
      : [];
    const referenceReview = referenceMapping.length
      ? referenceMapping.map(({ rowIndex, ...mapping }) => reviewFromMapping({ ...mapping, rowIndex }))
      : (isLoop && Array.isArray(generated)
        ? generated.flatMap((row, rowIndex) => row.referenceReview ? [{ rowIndex, ...row.referenceReview }] : [])
        : []);
    if (isLoop && (!Array.isArray(generated) || generated.length < Math.max(1, entry.minRows ?? 1))) {
      throw new AppError(`Generated table "${entry.name}" is empty or incomplete. Retry generation. Your saved table has not changed.`, 422);
    }
    const changes = isLoop && Array.isArray(generated) ? generated.map((row, index) => {
      const baseline = currentContents?.[entry.name]?.[index];
      if (!baseline) {
        // A row with nothing saved behind it keeps everything the model produced,
        // including the columns the AI may not edit but the template requires —
        // filtering to editable fields here made accepting a generated table fail
        // validation on save with "Missing required field".
        const content = { ...row };
        delete content.referenceReview;
        delete content.referenceEvidence;
        delete content.referenceMapping;
        delete content._referenceMapping;
        return content;
      }
      return { ...baseline, ...(row._rowId ? { _rowId: row._rowId } : {}), ...Object.fromEntries([TOPIC_SDG_IDS, TOPIC_SDG_MAPPING]
        .filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]])),
        ...Object.fromEntries(fields.filter(field => Object.hasOwn(row, field.name))
        .map(field => [field.name, row[field.name]])) };
    }) : generated;
    // Generation scope is derived from the template, so a model answering one
    // section often echoes the others back verbatim. An echo is not a
    // suggestion: keeping it fills the review with sections that show no change
    // and makes the instructor hunt for the one that actually moved. Only the
    // keys this group could write are compared, so a real edit is never dropped.
    const writtenKeys = [...fields.map(field => field.name), TOPIC_SDG_IDS, TOPIC_SDG_MAPPING];
    const baselineRows = currentContents?.[entry.name];
    const unchanged = isLoop
      ? Array.isArray(changes) && changes.length === (Array.isArray(baselineRows) ? baselineRows.length : -1) &&
        changes.every((row, index) => writtenKeys.every(key => row[key] === baselineRows[index]?.[key]))
      : changes === baselineRows;
    if (unchanged) { echoed.push(entry.label || entry.name); continue; }
    groups.push({
      id: `group_${groups.length + 1}`,
      operation: "REGENERATE",
      targetSection: entry.name,
      metadata: {
        freshGeneration: true,
        ...(contextReadKeysByKey[entry.name] ? { contextReadKeys: contextReadKeysByKey[entry.name] } : {}),
        ...(citationRequest ? { citationRequest } : {}),
        ...(referenceEvidenceByKey[entry.name]?.length ? { referenceEvidence: referenceEvidenceByKey[entry.name] } : {}),
        ...(referenceReview.length ? { referenceReview } : {}),
        ...(referenceMapping.length ? { referenceMapping } : {}),
        // The snapshot also survives a run whose citation sections ended up
        // empty (every selected book refused, or an exclusive set that cleared
        // the list): that is exactly the outcome the instructor needs explained
        // in review and recovery, not only in transient progress events.
        ...(selectionSummary && (referenceMapping.length || referenceEvidenceByKey[entry.name]?.length ||
          entry.semantic?.role === "references" || entry.semantic?.role === "learning_plan" ||
          ["references", "mixed"].includes(entry.resourceContent)) ? { selectionSummary } : {}),
      },
      authorization: { mode: isLoop ? "section_rows" : "section_text", targetSection: entry.name,
        ...(isLoop ? { fields: fields.map(field => field.name) } : {}) },
      changes,
    });
  }
  // A section may be written by one engine per proposal: apply order would
  // otherwise decide the winner, and the review surface stops offering
  // field-level review once a section carries two groups. Ids are renumbered
  // across the merge because both engines number their own groups from one.
  const merged = [...priorGroups, ...groups];
  // Nothing survived: report the phase failure rather than an empty proposal the
  // instructor would have to interpret.
  if (merged.length === 0) {
    // Naming the section that came back unchanged is the difference between an
    // instructor retrying once and one hunting for an edit they never made; the
    // generic line reads as a rejected request rather than a failed answer.
    const echoReason = echoed.length
      ? `SAM returned ${echoed.join(", ")} unchanged — it made no edits. Try again, or name the cells to complete.`
      : null;
    // An instructor-selected-book add that produced no group is not a generic
    // no-op: the requested append did not land. Name the book and the section,
    // and say plainly that nothing was added (live B3's silent drop). The run
    // stays a refusal — no draft edit, no fabricated citation.
    const selectedAddReason = selectionIntent?.referenceAction === "add" && selectionIntent.selectedBookIds?.length
      ? `The selected book was not added to ${selectionIntent.targetSections.join(", ")}: the request produced no new reference entry, so nothing was saved. The book is not already listed, and no unverified citation was inserted. Name the section's cells to complete, or rephrase the add.`
      : null;
    throw new AppError(selectedAddReason ?? echoReason ?? unfulfilledFacets?.[0]?.reason ?? "The request produced no reviewable changes. Nothing was saved.", 422);
  }
  const ownedSections = merged.map(group => group.targetSection);
  if (new Set(ownedSections).size !== ownedSections.length) {
    throw new AppError("Two engines claimed the same section for one request. Nothing was saved.", 500);
  }
  // Final book-specific outcomes are computed once over every finalized group,
  // then copied onto each group that carries the requested-selection snapshot.
  // Deriving them here (after referenceMapping exists) keeps "supported" distinct
  // from "actually installed as a citation", and keeps the diagnostic bounded.
  const enrichedSummary = enrichSelectionSummary(selectionSummary, merged, { referenceEvidenceByKey });
  const finalized = merged.map((group, index) => ({
    ...group,
    id: `group_${index + 1}`,
    ...(enrichedSummary && group.metadata?.selectionSummary
      ? { metadata: { ...group.metadata, selectionSummary: enrichedSummary } } : {}),
  }));
  const proposal = proposalService.createProposal({ ...context, template: structure,
    baselineContents: currentContents,
    groups: finalized,
    unfulfilledFacets });
  const validation = proposalService.validateProposal(proposal, currentContents ?? {}, { structure });
  if (!validation.valid) {
    throw new AppError(`Generated draft failed review validation: ${validation.errors.join(" ")}`, 422);
  }
  return proposalService.persistProposal(proposal, { signal });
}

module.exports = { persistFreshGenerationProposal };
