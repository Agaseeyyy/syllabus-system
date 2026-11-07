"use strict";

// Draft-stage catalog bindings (catalog-assisted generation, proposal §3-§4).
//
// The model that drafts the scheduled teaching blocks also names which retained
// catalog records it thinks belong to which content item, and says what each
// item IS. Both are FALLIBLE PROPOSALS, never verdicts: this module only decides
// whether a proposal is admissible for review.
//
// Three structural rules, because those are the failures that matter:
//  - a source binding resolves to a record actually retained in this request or
//    it is dropped. Nothing is looked up again, and no name becomes a book.
//  - annotations must account for every canonical content line of a block, or
//    the block keeps its deterministic classification. A half-annotated block
//    cannot quietly decide which lessons are searchable.
//  - annotations that would exempt every lesson the phrase rules call academic
//    are rejected for that block and recorded as a conflict, because "it is only
//    orientation content" is exactly how research ethics, gender responsiveness,
//    inclusion and responsible AI get dropped.

const { z } = require("zod");
const { lineMatchKey, contentItemKey } = require("./plan-topics");
const { catalogRefId } = require("./catalog-format");
const { catalogCitationIds } = require("./citation-registry");

const CONTENT_PURPOSES = ["academic_instruction", "institutional_administrative", "assessment_review", "milestone_deliverable"];

const MAX_ANNOTATED_BLOCKS = 40;
const MAX_ITEMS_PER_BLOCK = 24;
const MAX_SOURCES_PER_ITEM = 6;

// The internal half of the draft response. Deliberately small: item text, its
// purpose, and the exact source handles the model saw.
const DraftBlockAnnotationSchema = z.object({
  planKey: z.string().min(1).max(120),
  blockKey: z.string().min(1).max(160),
  items: z.array(z.object({
    text: z.string().min(1).max(600),
    purpose: z.enum(CONTENT_PURPOSES),
    sourceIds: z.array(z.string().min(1).max(160)).max(MAX_SOURCES_PER_ITEM).default([]),
  }).strict()).min(1).max(MAX_ITEMS_PER_BLOCK),
}).strict();

const DraftContentAnnotationsSchema = z.array(DraftBlockAnnotationSchema).max(MAX_ANNOTATED_BLOCKS);

function parseDraftAnnotations(value) {
  const parsed = DraftContentAnnotationsSchema.safeParse(value);
  return parsed.success ? { annotations: parsed.data, error: null } : { annotations: [], error: parsed.error.issues[0]?.message ?? "invalid annotations" };
}

// A block key is the week range the model itself wrote for that row. The server
// owns persistent identities, so the key only ever selects a row within this
// request, and an ambiguous or unknown key resolves to nothing. The line-set
// fallback exists only for annotations carried over from a pass whose rows a
// retry re-shipped with a different week column; an ordinary unknown key still
// claims nothing.
function resolveBlockRow(requirements, blockKey, items = null, allowLineFallback = false) {
  const key = lineMatchKey(blockKey);
  if (!key) return null;
  const matches = requirements.filter(requirement => lineMatchKey(requirement.weekText ?? "") === key);
  if (matches.length === 1) return matches[0];
  if (!allowLineFallback || matches.length > 1 || !items?.length) return null;
  // A retry may have rewritten the week column without changing the content.
  // The exact canonical line set is the stronger identity, but only when it
  // names one row; anything ambiguous still resolves to nothing.
  const itemKeys = new Set(items.map(item => lineMatchKey(item.text)));
  const byLines = requirements.filter(requirement => {
    const lineKeys = requirement.lineTexts.map(lineMatchKey);
    return lineKeys.length === itemKeys.size && new Set(lineKeys).size === lineKeys.length &&
      lineKeys.every(lineKey => itemKeys.has(lineKey));
  });
  return byLines.length === 1 ? byLines[0] : null;
}

/**
 * Every handle by which a retained record can legitimately be named. The two
 * handles the tool actually printed - RefId and BookId - identify one record.
 * A catalog citation alias (`b:…`, `d:…`) can be shared by imported rows with
 * different editions, so an alias claimed by more than one record is indexed as
 * ambiguous (null) and refused, never resolved by whichever search came first.
 * @param {Iterable<object>} candidates - retained catalog records
 * @returns {Map<string, object|null>} handle -> record, or null when ambiguous
 */
function indexRetainedSources(candidates) {
  const owner = new Map();
  const ambiguous = new Set();
  const claim = (handle, book) => {
    if (!handle) return;
    const previous = owner.get(handle);
    if (previous === undefined) owner.set(handle, book);
    else if (previous !== null && previous.id !== book.id) ambiguous.add(handle);
  };
  for (const book of candidates ?? []) {
    claim(catalogRefId(book), book);
    claim(book.id, book);
    for (const citationId of catalogCitationIds(book)) claim(citationId, book);
  }
  const index = new Map([...owner].map(([handle, book]) => [handle, ambiguous.has(handle) ? null : book]));
  return index;
}

/**
 * Validate draft annotations against canonical scheduled content and the
 * retained catalog pool.
 *
 * @param {Array<object>} annotations - parsed draft annotations
 * @param {Map<string, Array<object>>} requirementsByPlan - plan key -> requirement
 *   records built WITHOUT annotations. Their server-minted `rowId`, `lineTexts`
 *   and `academicLineKeys` are the canonical content this request must account
 *   for, and the row identity every key below is scoped by.
 * @param {Map<string, object|null>} sourcesByHandle - retained records indexed by
 *   every handle the tool showed; null marks an ambiguous alias
 * @returns {{classifications: object, bindings: object, declared: object, diagnostics: object}}
 *   the first three are keyed by plan key to a Map (or Set) of contentItemKey
 *   -> classification / proposed records / items that named any identifier,
 *   the same key plan-topics.js puts on each searchable topic.
 */
function resolveDraftAnnotations(annotations, requirementsByPlan, sourcesByHandle, { lineFallbackPlans = null } = {}) {
  const classifications = {};
  const bindings = {};
  // Items the draft named a source for, even when every identifier was
  // refused. Naming one and having it resolve is a proposal that can be
  // reviewed; naming one that resolves to nothing is an identified unresolved
  // binding, and the two must not collapse into "the draft asked for nothing".
  const declared = {};
  const diagnostics = { unknownPlans: 0, unmatchedBlocks: 0, incompleteBlocks: 0, classificationConflicts: 0,
    unknownSourceIds: 0, ambiguousSourceIds: 0, unboundItems: 0 };
  const byHandle = new Map(sourcesByHandle);
  for (const annotation of annotations ?? []) {
    const requirements = requirementsByPlan.get(annotation.planKey);
    if (!requirements) { diagnostics.unknownPlans++; continue; }
    const row = resolveBlockRow(requirements, annotation.blockKey, annotation.items, lineFallbackPlans?.has(annotation.planKey) === true);
    if (!row) { diagnostics.unmatchedBlocks++; continue; }
    const canonicalKeys = row.lineTexts.map(lineMatchKey);
    const itemKeys = annotation.items.map(item => lineMatchKey(item.text));
    // One item per canonical line, every canonical line accounted for.
    if (new Set(itemKeys).size !== itemKeys.length || new Set(canonicalKeys).size !== canonicalKeys.length ||
      canonicalKeys.some(key => !itemKeys.includes(key)) || itemKeys.some(key => !canonicalKeys.includes(key))) {
      diagnostics.incompleteBlocks++;
      continue;
    }
    // A label that would drop a lesson the phrase rules call required is a
    // per-item disagreement, and a disagreement never exempts silently: the
    // lesson stays required content and the conflict is recorded with it.
    const academicKeys = new Set(row.academicLineKeys ?? []);
    const planClassifications = classifications[annotation.planKey] ??= new Map();
    const planBindings = bindings[annotation.planKey] ??= new Map();
    const planDeclared = declared[annotation.planKey] ??= new Set();
    for (const item of annotation.items) {
      const lineKey = lineMatchKey(item.text);
      const conflict = academicKeys.has(lineKey) && item.purpose !== "academic_instruction";
      if (conflict) diagnostics.classificationConflicts++;
      planClassifications.set(contentItemKey(row.rowId, item.text), {
        purpose: conflict ? "academic_instruction" : item.purpose,
        purposeSource: conflict ? "conflict" : "model_annotation",
      });
      const resolved = [];
      for (const handle of item.sourceIds) {
        const book = byHandle.get(handle) ?? byHandle.get(handle.trim());
        if (book === null) { diagnostics.ambiguousSourceIds++; continue; }
        if (!book) { diagnostics.unknownSourceIds++; continue; }
        if (!resolved.some(candidate => candidate.id === book.id)) resolved.push(book);
      }
      planBindings.set(contentItemKey(row.rowId, item.text), resolved);
      if (item.sourceIds.length) planDeclared.add(contentItemKey(row.rowId, item.text));
      if (!resolved.length && item.sourceIds.length) diagnostics.unboundItems++;
    }
  }
  return { classifications, bindings, declared, diagnostics };
}

module.exports = {
  CONTENT_PURPOSES,
  MAX_ANNOTATED_BLOCKS,
  MAX_ITEMS_PER_BLOCK,
  MAX_SOURCES_PER_ITEM,
  DraftBlockAnnotationSchema,
  DraftContentAnnotationsSchema,
  indexRetainedSources,
  parseDraftAnnotations,
  resolveDraftAnnotations,
};
