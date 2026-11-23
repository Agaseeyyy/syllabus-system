"use strict";

const proposalService = require("./proposal-service");
const { isAiEditableTemplateField, TOPIC_SDG_IDS, TOPIC_SDG_MAPPING } = require("@syllabus-system/shared");
const { AppError } = require("../../../shared/utils/AppError");
const { reviewFromMapping } = require("../references/topic-citation-bindings");
const { learningPlanColumnRoles } = require("../../templates");
const { normalizeGeneratedValue } = require("./learning-outcome-list");
const { enforceWeek1Orientation } = require("./week1-orientation-guard");

// §78/M8 + §79 — a REGENERATE answer must never silently blank a populated
// academic cell. SAM can emit `content_area: ""` / `desired_learning_outcomes: ""`
// as own properties for a row it did not rewrite; the allow-list overwrite used
// to accept them verbatim. Keep the saved value unless the instructor explicitly
// asked for removal. §79 extends the same guard to a POPULATED references cell:
// a blank references cell in the baseline (empty week, care week) stays blank,
// but a saved citation must not vanish just because the model emitted "".
const REMOVAL_INTENT = /\b(remove|delete|clear|blank|empty|strip|erase|wipe|omit|drop)\b/i;

function requestsExplicitRemoval(instruction) {
  return REMOVAL_INTENT.test(String(instruction ?? ""));
}

function isBlankCell(value) {
  if (value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  return value
    .replace(/<br\s*\/?>/gi, "")
    .replace(/<\/?(?:p|div|span|ul|li|strong|em|b|i)[^>]*>/gi, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/<[^>]+>/g, "")
    .trim().length === 0;
}

/**
 * Merge one regenerated loop row against its saved baseline. A model-supplied
 * `_rowId` is never accepted for an existing row: REGENERATE rewrites content,
 * it does not mint new row identities. Blank cells (including a populated
 * baseline references cell) are repaired from the baseline unless the
 * instruction explicitly requests removal.
 */
function mergeRegeneratedRow({ row = {}, baseline = null, fields = [], referencesField = null, explicitRemoval = false } = {}) {
  if (!baseline) {
    // A row with nothing saved behind it keeps everything the model produced,
    // including columns the AI may not edit but the template requires.
    const content = { ...row };
    for (const key of ["referenceReview", "referenceEvidence", "referenceMapping", "_referenceMapping", "citationDiagnostics"]) delete content[key];
    return content;
  }
  // Include the references column even when a caller's field list omits it:
  // a populated saved bibliography must survive a blank regeneration value.
  const preservedFields = referencesField && !fields.some(field => field.name === referencesField)
    ? [...fields, { name: referencesField }] : fields;
  const repaired = {};
  if (!explicitRemoval) {
    for (const field of preservedFields) {
      if (!Object.hasOwn(row, field.name)) continue;
      // A blank saved references cell is legitimate (empty week, care week).
      if (isBlankCell(row[field.name]) && !isBlankCell(baseline[field.name])) repaired[field.name] = baseline[field.name];
    }
  }
  return { ...baseline,
    // Keep the saved identity verbatim; never take a model-generated id here.
    ...(Object.hasOwn(baseline, "_rowId") ? { _rowId: baseline._rowId } : {}),
    ...Object.fromEntries([TOPIC_SDG_IDS, TOPIC_SDG_MAPPING]
      .filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]])),
    ...Object.fromEntries(fields.filter(field => Object.hasOwn(row, field.name))
      .map(field => [field.name, row[field.name]])),
    ...repaired };
}

/**
 * Defense in depth: after the merge, no populated baseline cell may be blank.
 * Repair from the baseline; if the baseline itself cannot supply the value,
 * fail loud with a 422 instead of silently dropping content. References are
 * repaired only when the saved cell is populated; a blank saved references
 * cell (empty week, care week) and a new row with no baseline stay blank.
 */
function verifyCoreCellOccupancy({ changes = [], baselineRows = [], fields = [], referencesField = null, explicitRemoval = false, section = "section" } = {}) {
  if (explicitRemoval || !Array.isArray(changes) || !Array.isArray(baselineRows)) return changes;
  const coreFields = fields.filter(field => field.name !== referencesField);
  for (let index = 0; index < changes.length; index++) {
    const row = changes[index];
    if (!row || typeof row !== "object") continue;
    const baseline = baselineRows[index];
    for (const field of coreFields) {
      if (!isBlankCell(row[field.name])) continue;
      if (baseline && typeof baseline === "object" && !isBlankCell(baseline[field.name])) {
        // The primary merge already repairs this; a surviving blank means the
        // model value bypassed the guard. Repair again, but never guess content.
        row[field.name] = baseline[field.name];
        console.warn(`[ai/generation] preserved ${section}[${index}].${field.name} from baseline after a blank regeneration value (§78/M8).`);
      } else if (!baseline || typeof baseline !== "object") {
        // No saved row behind this generated row: a blank core cell cannot be
        // repaired from a trusted source. Fail loud rather than blank it.
        throw new AppError(`A generated row for ${section} came back with empty required cells; nothing changed. Retry generation.`, 422);
      }
      // Both baseline and generated cell blank: legitimate (e.g. care week).
    }
    // §79 — references were excluded from the original guard: a populated
    // Week-17 citation was blanked byte-for-byte on REGENERATE. Preserve only a
    // saved, non-blank cell; do not require references on new/empty weeks.
    if (referencesField && isBlankCell(row[referencesField]) && baseline && typeof baseline === "object" &&
      !isBlankCell(baseline[referencesField])) {
      row[referencesField] = baseline[referencesField];
      console.warn(`[ai/generation] preserved ${section}[${index}].${referencesField} from baseline after a blank regeneration value (§79/C3).`);
    }
  }
  return changes;
}

// Full-generation review uses the same durable baseline and apply path as edits.
async function persistFreshGenerationProposal({ suggestion, structure, currentContents, citationRequest = null, referenceEvidenceByKey = {}, contextReadKeysByKey = {}, priorGroups = [], excludeSections = [], unfulfilledFacets = [], selectionIntent = null, instruction = null, courseDescription = "", signal, ...context }) {
  signal?.throwIfAborted();
  // Week-1 orientation is enforced at the single choke point shared by the
  // chunked/full, single-section and multi-section paths, after generation and
  // citation assignment but before the proposal is persisted. Only Week-1
  // learning-plan rows (and the two-column outline projection) may change.
  const week1 = enforceWeek1Orientation({ suggestion, structure, courseDescription, instruction });
  suggestion = week1.suggestion;
  const week1Report = week1.report;
  if (week1Report.repaired.length || week1Report.issues.length) {
    console.warn(`[ai/generation] Week-1 orientation guard: ${JSON.stringify(week1Report)}`);
  }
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
    const referencesField = isLoop ? learningPlanColumnRoles(entry).referencesField : null;
    const explicitRemoval = requestsExplicitRemoval(instruction);
    // §98: normalize ONLY freshly generated topic-outcome values into a real
    // ordered list. This runs before the baseline merge so previously saved
    // content restored from the draft is never touched. Other roles keep their
    // generated value by identity.
    const generated = normalizeGeneratedValue({ value: suggestion[entry.name], entry });
    if (isLoop && (!Array.isArray(generated) || generated.length < Math.max(1, entry.minRows ?? 1))) {
      throw new AppError(`Generated table "${entry.name}" is empty or incomplete. Retry generation. Your saved table has not changed.`, 422);
    }
    const changes = isLoop && Array.isArray(generated) ? generated.map((row, index) => mergeRegeneratedRow({
      row, baseline: currentContents?.[entry.name]?.[index], fields, referencesField, explicitRemoval,
    })) : generated;
    if (isLoop && Array.isArray(changes)) {
      verifyCoreCellOccupancy({ changes, baselineRows: currentContents?.[entry.name] ?? [], fields,
        referencesField, explicitRemoval, section: entry.label || entry.name });
    }
    // §78/M8 — preserving a saved `_rowId` changes the identity the citation
    // planner minted for that row. Rebind every reference mapping/review to the
    // identity actually written into `changes`, or apply would see a stale
    // mapping (and the document gate would reject the row).
    const rowIdRemap = new Map();
    if (isLoop && Array.isArray(generated)) generated.forEach((row, index) => {
      if (row?._rowId && changes[index]?._rowId && row._rowId !== changes[index]._rowId) {
        rowIdRemap.set(row._rowId, changes[index]._rowId);
      }
    });
    const remapRowId = mapping => rowIdRemap.has(mapping?.rowId) ? { ...mapping, rowId: rowIdRemap.get(mapping.rowId) } : mapping;
    // The citation binding contract is the single source of truth: server-owned
    // mappings travel in group metadata (apply materializes them as
    // `_referenceMapping`), and the legacy per-row review shape the UI reads
    // is DERIVED from the mapping, never written separately (plan §G–H).
    const referenceMapping = isLoop && Array.isArray(generated)
      ? generated.flatMap((row, rowIndex) => row.referenceMapping ? [{ rowIndex, ...remapRowId(row.referenceMapping) }] : [])
      : [];
    const referenceReview = referenceMapping.length
      ? referenceMapping.map(({ rowIndex, ...mapping }) => reviewFromMapping({ ...mapping, rowIndex }))
      : (isLoop && Array.isArray(generated)
        ? generated.flatMap((row, rowIndex) => row.referenceReview ? [{ rowIndex, ...remapRowId(row.referenceReview) }] : [])
        : []);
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
        // Week-1 repair is recorded on the section that was repaired so the
        // instructor and the live job trace can see exactly which rule fired.
        ...(week1Report.repaired.find(item => item.plan === entry.name)
          ? { week1Orientation: week1Report.repaired.find(item => item.plan === entry.name) } : {}),
        // §66 per-run discovery diagnostics; absent on the kill-switch path.
        ...(Array.isArray(generated) ? generated.find(row => row?.citationDiagnostics)?.citationDiagnostics ?? {} : {}),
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
  const finalized = merged.map((group, index) => ({ ...group, id: `group_${index + 1}` }));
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

module.exports = { persistFreshGenerationProposal, mergeRegeneratedRow, verifyCoreCellOccupancy, isBlankCell, requestsExplicitRemoval };
