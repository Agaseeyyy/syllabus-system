"use strict";

const proposalService = require("./proposal-service");
const { isAiEditableTemplateField, TOPIC_SDG_IDS, TOPIC_SDG_MAPPING } = require("@syllabus-system/shared");
const { AppError } = require("../../../shared/utils/AppError");
const { reviewFromMapping, citationCellHash } = require("../references/topic-citation-bindings");
const { citationLinesFromReferenceText, joinReferenceLines } = require("../references/citation-matching");
const { learningPlanColumnRoles } = require("../../templates");
const { normalizeGeneratedValue } = require("./learning-outcome-list");
const { NO_CHANGE_MESSAGE } = require("./no-op");
const { annotationMetadataFor } = require("../../annotations");

// Named, machine-readable reasons for every group this builder drops. The
// generic "no reviewable changes" copy hid a wiring bug for a whole term: a
// section excluded before the diff looked exactly like a section SAM returned
// unchanged. Every drop now records which of these fired, in the log and in
// the terminal copy, so the next failure is diagnosable without instrumentation.
const DROP_REASONS = Object.freeze({
  SECTION_EXCLUDED_FOR_OPS_ENGINE: "section_excluded_for_ops_engine",
  SECTION_UNCHANGED_VS_BASELINE: "section_unchanged_vs_baseline",
  NO_SECTIONS_GENERATED: "no_sections_generated",
  NO_REVIEWABLE_CHANGES: "no_reviewable_changes",
  NO_CHANGES: "no_changes",
});

function noteDrop(reason, detail = {}) {
  console.info(`[ai/generation] proposal drop ${reason} ${JSON.stringify(detail)}`);
  return { reason, ...detail };
}

/**
 * Derive the sections that must be excluded from a fresh proposal from the
 * groups the bounded engine ACTUALLY emitted — never from the ownership
 * constraint alone and never from the instruction's phrasing. A section the
 * operations phase was allowed to own but never wrote has no group to collide
 * with: excluding it here would silently drop the only generated group (the
 * "no reviewable changes" defect on every-week citation runs).
 */
function effectiveExcludeSections({ excludeSections = [], priorGroups = [] } = {}) {
  const owned = new Set(priorGroups.map(group => group?.targetSection));
  return excludeSections.filter(section => owned.has(section));
}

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

// Author surname + year identifies a citation across restyling. Used only to
// avoid re-adding a line the candidate already carries in a different style.
function citationLineIdentity(line) {
  const tokens = String(line ?? "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const year = tokens.find(token => /^(?:19|20)\d{2}$/.test(token)) ?? "";
  return `${tokens.slice(0, 2).join(" ")}|${year}`;
}

/**
 * §79 line-level retention. A candidate may append new sources, but it may not
 * silently drop an already-saved, verified citation line — whether the planner
 * blanked the whole cell because the week was "unavailable" or dropped one of
 * several lines while restyling. An explicit removal/clear instruction is the
 * only thing that allows saved lines to disappear.
 */
function retainExistingCitationLines({ candidate, saved, explicitRemoval = false, section = "section" } = {}) {
  if (explicitRemoval || typeof saved !== "string") return candidate;
  const savedLines = citationLinesFromReferenceText(saved);
  if (!savedLines.length) return candidate;
  const candidateLines = citationLinesFromReferenceText(candidate);
  const present = new Set(candidateLines.map(citationLineIdentity));
  const missing = savedLines.filter(line => !present.has(citationLineIdentity(line)));
  if (!missing.length) return candidate;
  // Byte-for-byte restore of the whole saved cell when the candidate emitted no
  // citation lines (the observed Week-17 224 -> 0 deletion). Otherwise re-emit
  // the saved lines in their original order and append only genuinely new ones.
  if (candidateLines.length === 0) return saved;
  const merged = [...savedLines];
  for (const line of candidateLines) {
    if (!merged.some(existing => citationLineIdentity(existing) === citationLineIdentity(line))) merged.push(line);
  }
  console.warn(`[ai/generation] §79 retained ${missing.length} saved reference line(s) in ${section} after a candidate dropped them.`);
  return joinReferenceLines(merged);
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
    // §79 — blank-cell repair alone is not enough: a planner round can emit a
    // non-blank cell that still omits one of several saved citations. Retain
    // every saved line while allowing newly added ones.
    if (referencesField && Object.hasOwn(row, referencesField)) {
      const candidate = repaired[referencesField] ?? row[referencesField];
      const retained = retainExistingCitationLines({ candidate, saved: baseline[referencesField] });
      if (retained !== candidate) repaired[referencesField] = retained;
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
        // repaired from a trusted source. Name the exact cell and log it always
        // so a transient model omission is diagnosable from the server log.
        const message = `Generated ${section} row ${index + 1} has an empty required cell "${field.name}" (empty required cells cannot be saved); nothing changed. Retry generation.`;
        console.warn(`[ai/generation] empty generated cell: ${message}`);
        const error = new AppError(message, 422);
        error.reasonCode = "EMPTY_GENERATED_CELL";
        error.data = { section, rowIndex: index, field: field.name };
        throw error;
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
    if (referencesField && baseline && typeof baseline === "object" && typeof baseline[referencesField] === "string") {
      const before = row[referencesField];
      row[referencesField] = retainExistingCitationLines({ candidate: before, saved: baseline[referencesField], section: `${section}[${index}]` });
      if (row[referencesField] !== before) {
        console.warn(`[ai/generation] §79 retained saved reference line(s) in ${section}[${index}] after a partial candidate drop.`);
      }
    }
  }
  return changes;
}

/**
 * §150 — fail-closed exclusivity at the fresh-generation persistence boundary.
 * The full/auto path used to persist straight through with no exclusive check:
 * §149's boundary probe saw 14 NEW non-selected reference lines reach the
 * proposal. Every reference-bearing section is covered here — free-text ones
 * through the shared canonical guard, and weekly LP cells through the same
 * registry/mapping helpers the planner finalizer uses. Prior and restyled lines
 * stay; only NEW non-selected identities are refused with a named-line 422.
 */
async function assertExclusiveFreshGenerationOutput({ structure, suggestion, groups = [], currentContents, permittedBooks = [], citationRequest = null, referenceEvidenceByKey = {}, exclusiveBooks = false, onEvent = null }) {
  if (!exclusiveBooks) return;
  const { assertExclusiveReferenceSections, quoteRefusalLine, formatPermittedTitles, selectedTitleFor } = require("./reference-postprocess");
  const candidate = { ...suggestion };
  for (const group of groups) candidate[group.targetSection] = group.changes;
  await assertExclusiveReferenceSections({ structure, candidate, currentContents, permittedBooks, citationRequest, onEvent });

  const { learningPlanColumnRoles } = require("../../templates");
  const { citationLinesFromReferenceText, matchesFormattedCitation, parseCatalogEntries } = require("../references/citation-matching");
  const { formatCatalogBooks } = require("../references/catalog-format");
  const { bookMeetsCitationPolicy } = require("../references/citation-policy");
  const { resolveCitationRegistry } = require("../references/citation-registry");
  const { validateRowMapping } = require("../references/topic-citation-bindings");
  const { AppError } = require("../../../shared/utils/AppError");
  const permitted = (permittedBooks ?? []).filter(book => book?.id && bookMeetsCitationPolicy(book, citationRequest ?? null));
  const selectedEntries = permitted.length ? parseCatalogEntries([formatCatalogBooks(permitted)]) : [];
  const permittedIds = new Set(permitted.map(book => book.id));
  const permittedTitles = formatPermittedTitles(permitted.map(book => book.title));
  const permittedText = permittedTitles
    ? `The instructor-selected books are ${permittedTitles}. `
    : "No instructor-selected books are eligible for the requested source types. ";
  for (const entry of structure?.loops ?? []) {
    const { referencesField } = learningPlanColumnRoles(entry);
    if (!referencesField || !Array.isArray(candidate[entry.name])) continue;
    const rows = candidate[entry.name];
    const savedRows = Array.isArray(currentContents?.[entry.name]) ? currentContents[entry.name] : [];
    const allLines = [...new Set([
      ...rows.flatMap(row => citationLinesFromReferenceText(row?.[referencesField])),
      ...savedRows.flatMap(row => citationLinesFromReferenceText(row?.[referencesField])),
    ])];
    if (!allLines.length) continue;
    const evidence = [...Object.values(referenceEvidenceByKey ?? {}).flat(), ...savedRows.flatMap(row => {
      const checked = validateRowMapping(row?._referenceMapping);
      if (!checked.ok) return [];
      return checked.mapping.sources.flatMap((source, index) => source.kind === "web" ? [] :
        [{ bookId: source.bookId, renderedCitation: checked.mapping.renderedCitations[index] }]);
    })];
    // An identity-resolution outage must not quietly accept unknown lines.
    let registry;
    try { registry = await resolveCitationRegistry(allLines.join("\n"), [], undefined, evidence); }
    catch (_) { registry = { byLine: new Map() }; }
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      if (!row || typeof row !== "object") continue;
      const previous = row._rowId
        ? savedRows.find(item => item?._rowId === row._rowId) ?? savedRows[index]
        : savedRows[index];
      const previousLines = new Set(citationLinesFromReferenceText(previous?.[referencesField]));
      const priorIds = new Set([...previousLines].map(line => registry.byLine.get(line)?.id).filter(Boolean));
      for (const line of citationLinesFromReferenceText(row[referencesField])) {
        if (previousLines.has(line)) continue;
        const book = registry.byLine.get(line);
        if (selectedEntries.some(record => matchesFormattedCitation(line, record))) continue;
        if (book && (permittedIds.has(book.id) || priorIds.has(book.id))) continue;
        const reason = book && !permittedIds.has(book.id)
          ? `it resolves to ${selectedTitleFor(book)}, which is not in the instructor-selected books`
          : "its identity could not be resolved to an instructor-selected catalog record";
        const error = new AppError(`The new reference ${quoteRefusalLine(line)} in "${entry.name}" row ${index + 1} was refused because ${reason}. ` +
          `${permittedText}No content was changed.`, 422);
        error.reasonCode = "EXCLUSIVE_BOOKS_NEW_REFERENCE";
        error.data = { section: entry.name, rowIndex: index, field: referencesField, citation: line, bookId: book?.id ?? null };
        try { onEvent?.("guard_rejected", error.message); } catch (_) {}
        throw error;
      }
    }
  }
}

// Full-generation review uses the same durable baseline and apply path as edits.
async function persistFreshGenerationProposal({ annotationMappings = [], suggestion, structure, currentContents, citationRequest = null, referenceEvidenceByKey = {}, contextReadKeysByKey = {}, priorGroups = [], excludeSections = [], unfulfilledFacets = [], selectionIntent = null, instruction = null, exclusiveBooks = false, priorityBooks = [], attachSelectedBookOverride = false, onEvent = null, signal, ...context }) {
  signal?.throwIfAborted();
  // Week 1 is proposal content, never a deterministic rewrite target. The old
  // Week-1 guard also re-projected two-column outlines after repairing the
  // plan; that automatic Week-1 outline sync went with the guard. Outline
  // changes now come from generation or the linked-update path.
  // Sections another engine owns for this request. Generation scope is derived
  // from the template (a reference-like entry registers everywhere), so the
  // generator can still produce content for them; it is dropped here rather
  // than allowed to collide with the group that owns it. Callers derive this
  // list from the groups their bounded phase actually emitted (see
  // effectiveExcludeSections) so an unexecuted ownership constraint can never
  // remove the only generated group before the diff.
  const excluded = new Set(excludeSections);
  const groups = [];
  const echoed = [];
  const dropReasons = [];
  for (const entry of [...(structure?.variables ?? []), ...(structure?.loops ?? [])]) {
    if (!Object.hasOwn(suggestion, entry.name)) {
      dropReasons.push(noteDrop(DROP_REASONS.NO_SECTIONS_GENERATED, { section: entry.name }));
      continue;
    }
    if (excluded.has(entry.name)) {
      dropReasons.push(noteDrop(DROP_REASONS.SECTION_EXCLUDED_FOR_OPS_ENGINE, { section: entry.name }));
      continue;
    }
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
      ? generated.flatMap((row, rowIndex) => {
        if (!row.referenceMapping) return [];
        const mapping = { rowIndex, ...remapRowId(row.referenceMapping) };
        // The merge above may have retained saved citation lines in the
        // shipped cell (mergeRegeneratedRow §79) after the binding was
        // finalised against the candidate cell. The lifted binding must
        // describe the cell this proposal actually ships.
        if (referencesField && Object.hasOwn(changes[rowIndex] ?? {}, referencesField)) {
          const shippedCell = String(changes[rowIndex][referencesField] ?? "");
          mapping.renderedCell = shippedCell;
          mapping.citationCellHash = citationCellHash(shippedCell);
        }
        return [mapping];
      })
      : [];
    const mappingReview = referenceMapping.map(({ rowIndex, ...mapping }) => reviewFromMapping({ ...mapping, rowIndex }));
    // A repaired row whose scoped re-plan failed carries only a fallback
    // review, while other rows in the same section still have mappings. The
    // mapping-derived review is authoritative for its own row; append the
    // fallback reviews for rows that have no mapping, deduped by rowIndex.
    const mappedRowIndices = new Set(mappingReview.map(review => review.rowIndex));
    const fallbackReview = isLoop && Array.isArray(generated)
      ? generated.flatMap((row, rowIndex) => row.referenceReview && !row.referenceMapping && !mappedRowIndices.has(rowIndex)
        ? [{ rowIndex, ...remapRowId(row.referenceReview) }]
        : [])
      : [];
    const referenceReview = mappingReview.length === 0
      ? fallbackReview
      : fallbackReview.length
        ? [...mappingReview, ...fallbackReview].sort((left, right) => left.rowIndex - right.rowIndex)
        : mappingReview;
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
    if (unchanged) {
      dropReasons.push(noteDrop(DROP_REASONS.SECTION_UNCHANGED_VS_BASELINE, { section: entry.label || entry.name }));
      echoed.push(entry.label || entry.name);
      continue;
    }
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
        // The AI annotation pass travels beside sdgMappings, scoped to this
        // group's section; a failed or skipped pass adds nothing.
        ...annotationMetadataFor(annotationMappings, entry.name),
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
    const reason = dropReasons[0]?.reason ?? DROP_REASONS.NO_REVIEWABLE_CHANGES;
    // Honest no-op: every GENERATED section was compared against the durable
    // baseline and matched byte-for-byte, and no bounded group was lost. That
    // is the fully-cited bulk case (S2) — a truthful no_changes terminal that
    // names what was checked, never a failed GENERATION. A narrow answer leaves
    // other template entries ungenerated (NO_SECTIONS_GENERATED); those were
    // never edited and must not turn the honest zero into the misleading
    // "made no edits" 422. Only that one extra reason is tolerated, so §104's
    // other semantics (selected-book add, excluded sections, prior groups)
    // stay exactly as they were. A selected-book add is NOT a no-op (B3): its
    // named refusal below is preserved verbatim.
    const anyUnchanged = dropReasons.some(item => item.reason === DROP_REASONS.SECTION_UNCHANGED_VS_BASELINE);
    const onlyUntouched = dropReasons.every(item =>
      item.reason === DROP_REASONS.SECTION_UNCHANGED_VS_BASELINE || item.reason === DROP_REASONS.NO_SECTIONS_GENERATED);
    if (!selectedAddReason && anyUnchanged && onlyUntouched && priorGroups.length === 0) {
      const mixed = dropReasons.some(item => item.reason === DROP_REASONS.NO_SECTIONS_GENERATED);
      const message = mixed
        ? "No additional references could be verified for the remaining weeks; existing citations were preserved."
        : `${NO_CHANGE_MESSAGE} Checked ${echoed.join(", ")} against the saved draft: every generated section already matched (${DROP_REASONS.SECTION_UNCHANGED_VS_BASELINE}).`;
      noteDrop(DROP_REASONS.NO_CHANGES, { sections: echoed, reason });
      return { noChanges: true, message, reasonCode: mixed ? DROP_REASONS.NO_CHANGES : DROP_REASONS.SECTION_UNCHANGED_VS_BASELINE };
    }
    const message = selectedAddReason ?? echoReason ?? unfulfilledFacets?.[0]?.reason ??
      `The request produced no reviewable changes (reason: ${reason}). Nothing was saved.`;
    const error = new AppError(message, 422);
    error.dropReason = reason;
    error.dropReasons = dropReasons;
    noteDrop(reason, { message });
    throw error;
  }
  const ownedSections = merged.map(group => group.targetSection);
  if (new Set(ownedSections).size !== ownedSections.length) {
    throw new AppError("Two engines claimed the same section for one request. Nothing was saved.", 500);
  }
  await assertExclusiveFreshGenerationOutput({ structure, suggestion, groups: merged, currentContents,
    permittedBooks: priorityBooks, citationRequest, referenceEvidenceByKey, exclusiveBooks, onEvent });
  // §151 — only the full/auto exclusive path opts in. The persisted group
  // metadata carries the one consolidated question, so it survives reload;
  // per-target answers are written back to the same group by the PATCH route.
  if (attachSelectedBookOverride && exclusiveBooks) {
    const { buildSelectedBookOverrideQuestion } = require("./reference-postprocess");
    const question = buildSelectedBookOverrideQuestion({ groups: merged, selectedBooks: priorityBooks, exclusiveBooks });
    const owner = merged.find(group => Array.isArray(group?.metadata?.referenceReview) && !group.metadata?.clarification);
    if (question && owner) owner.metadata = { ...owner.metadata, clarification: question };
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

module.exports = {
  persistFreshGenerationProposal, mergeRegeneratedRow, verifyCoreCellOccupancy,
  assertExclusiveFreshGenerationOutput,
  isBlankCell, requestsExplicitRemoval, retainExistingCitationLines,
  effectiveExcludeSections, DROP_REASONS,
};
