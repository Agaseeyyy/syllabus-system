"use strict";

// Deterministic reference post-processing shared by the section and chunked
// generation paths. Both paths apply the same sequence: unconditional
// idempotent repair, categorized-group rebuild for example-carrying variables,
// and author-span humanization. Grounding gaps and retry loops stay
// path-specific (they differ by construction), but the fix-up passes below
// are identical.

const { repairReferencesFromCatalog, parseCatalogEntries, joinReferenceLines } = require("../references");
const { weekSpanFrom } = require("./delta-validator");
const { resolveRefIdSelection } = require("../references/reference-repair");
const { humanizeReferenceEntries } = require("../references/reference-humanizer");
const { KOHA_MIN_CITES, REFERENCE_TOTAL_ENTRIES } = require("../references/constants");
const { extractRequestedConcepts } = require("./requested-concepts");
const {
  canonicalizeBooksList,
  canonicalizePlainTextReferences,
  findReferenceCategories,
  normalizeRubricTableAlignment,
  ensureTableWrappers,
} = require("../references/reference-html");

// FIX A writer-site audit (§51). Of the nine `\n`-join sites in the brief:
//  - :280 stripUnsupportedOperationLines  -> payload VALUE, not a cell. Kept
//    plain; operation-text.js owns server-side rendering into the Books list.
//  - :322 rewritePartialOperationInstructions -> human review PROSE. Not a cell.
//  - :562 retainDowngradedPriorSources.renderedCell -> mapping record; F4 hash
//    is recomputed from the final cell downstream, so no cell write here.
//  - :890 composeCellWithRetained / :1196 / :1255 -> weekly plain-text cells;
//    no formatted baseline example, so deliberately NOT converted (an existing
//    RF05 test also pins plain-text sections to their separator style).
//  - reference-repair.js:867 -> outside the allowed file set; its formatted
//    output is canonicalized by canonicalizeBooksList below after the repair.
//  - html-adapters.js:327 -> empty cell: routed through F0 (canonical wrapper).
//  - html-adapters.js:362 -> non-canonical HTML fallback: left as-is (no Books
//    heading, so the baseline shape does not apply).
const RUBRIC_BEARING_FIELD = /rubric|assessment_measures/i;

// §58: a reference-bearing field whose template example demonstrates the
// canonical Books list (the real "Books\nMichael T. Kalkbrenne. 2021. …" 1627
// char example). Weekly plain-text reference cells have no such formatted
// baseline and are deliberately left alone (they keep their separator style).
const BOOKS_SHAPED_EXAMPLE = /^\s*(books|references)\s*[\r\n]/i;
function isBooksShapedReferenceEntry(entry) {
  const name = String(entry?.name ?? "");
  const example = entry?.exampleContent;
  return /reference|bibliograph/i.test(name) &&
    typeof example === "string" && example.trim().length >= 200 &&
    BOOKS_SHAPED_EXAMPLE.test(example);
}

function isRubricBearingEntry(entry) {
  const name = String(entry?.name ?? "");
  const example = entry?.exampleContent;
  return RUBRIC_BEARING_FIELD.test(name) &&
    typeof example === "string" && (/<table\b/i.test(example) || /\|/.test(example));
}

// Shared post-generation choke point. clearUnverifiableReferencesOnOutage is
// called by BOTH the section and chunked paths after their generation passes;
// reusing it keeps deterministic formatting in one gate cycle with no new file.
// §58: reference-bearing fields join rubric fields here — the same single gate
// owns both canonical shapes. Rubric and reference detectors are mutually
// exclusive (field-name + template-example based), so neither path sees the
// other's transformation.
function normalizeDeterministicOutputFormatting(entries, result) {
  for (const entry of entries ?? []) {
    const key = entry?.name;
    if (typeof key !== "string" || typeof result?.[key] !== "string") continue;
    if (isRubricBearingEntry(entry)) {
      // Deliberately skipped: grading_system / grading_computation (no table
      // example), weekly reference cells (plain text), all other prose fields.
      // §54: wrap orphan table sections FIRST (the model often emits <thead>/
      // <tbody> without a <table> parent); the alignment pass then sees real
      // tables and centers headers/scores. Any field that already carries a
      // table is untouched by the wrapper (idempotent), so §51 is preserved.
      result[key] = normalizeRubricTableAlignment(ensureTableWrappers(result[key]));
      continue;
    }
    if (isBooksShapedReferenceEntry(entry)) {
      // Plain-text additions (full/chunked path) become the canonical Books
      // list; already-canonical cells (segment path) are byte-identical.
      result[key] = canonicalizePlainTextReferences(result[key]);
    }
  }
}

// §60 — third call site of the SAME normalization gate. The bounded operations
// path (ai.service.js runAuthorizedUpdatePath) returns before both existing
// gates (full: generate-chunked.js:1088; segment: section-reference-postprocess.js:234)
// and writes generated values into `groups[].changes[].values[].value.text`
// rather than a keyed result object. This adapter maps each payload under its
// group's targetSection into the identical mutually-exclusive rubric/reference
// detectors. For a Books-shaped reference field it canonicalizes the WHOLE cell
// (existing field content + the operation's additions) into one Books/ul/li blob
// via the §51 F0 writer; the apply-time executor then writes that blob verbatim,
// so no mixed cell can reach the bibliography policy check. Prose/history fields
// are byte-identical, rich-text marks are left untouched, and every transform
// is idempotent. Invoked after finalizeScopedCitationGroups and before
// createProposal — the symmetric finalization point of the other two paths.
function normalizeOperationGroupsFormatting(groups, currentContents, structure) {
  const { citationLinesFromReferenceText } = require("../references/citation-matching");
  const { canonicalizeWholeReferenceCell } = require("../references/reference-html");
  const entries = [...(structure?.variables ?? []), ...(structure?.loops ?? [])].map((entry) => ({
    name: entry?.name,
    exampleContent: entry?.exampleContent,
    resourceContent: entry?.resourceContent,
  }));
  for (const group of groups ?? []) {
    const key = group?.targetSection;
    const values = group?.changes?.values;
    if (typeof key !== "string" || !Array.isArray(values)) continue;
    const entry = entries.find(candidate => candidate.name === key);
    if (!entry) continue;
    const withValue = values.map(payload => {
      const rich = Boolean(payload?.value && typeof payload.value === "object" && typeof payload.value.text === "string");
      const text = rich ? payload.value.text : typeof payload?.value === "string" ? payload.value : null;
      return { payload, rich, text };
    }).filter(item => typeof item.text === "string");
    if (!withValue.length) continue;
    if (isRubricBearingEntry(entry)) {
      // Same §54/§57 wrapping + centering as the full/segment paths.
      for (const { payload, rich, text } of withValue) {
        const result = { [key]: text };
        normalizeDeterministicOutputFormatting(entries, result);
        if (result[key] === text) continue;
        if (rich) payload.value = { ...payload.value, text: result[key] };
        else payload.value = result[key];
      }
      continue;
    }
    if (!isBooksShapedReferenceEntry(entry)) continue; // ordinary prose/history: byte-identical
    // Merge the existing field's citation lines with every authorized addition,
    // then canonicalize the merged whole cell once through the shared F0 writer.
    const addedLines = withValue.flatMap(({ text }) => citationLinesFromReferenceText(text));
    if (!addedLines.length) continue;
    const existing = typeof currentContents?.[key] === "string" ? currentContents[key] : "";
    const merged = citationLinesFromReferenceText(existing);
    for (const line of addedLines) if (!merged.includes(line)) merged.push(line);
    if (!merged.length) continue;
    const wholeCell = canonicalizeWholeReferenceCell(merged.join("\n"));
    if (!wholeCell || wholeCell === existing) continue;
    for (const { payload, rich } of withValue) {
      if (rich) payload.value = { ...payload.value, text: wholeCell };
      else payload.value = wholeCell;
    }
  }
}

// Template-example variables carry institutional content (websites, tools)
// copied verbatim; grounding passes must not treat them as catalog citations.
function hasTemplateExampleContent(entry) {
  // Mirror of prompts.js F2, calibrated to the real 1627-char "Books\n…"
  // template example. Short prose examples do not authorize the categorized
  // HTML path (nor an outage exemption) — see resource-content-scope tests.
  /* eslint-disable no-undef -- pre-existing undefined `exampleContent` global; dead branch left byte-identical */
  const formattedExample =
    typeof exampleContent === "string" && exampleContent.trim().length >= 200 &&
    /^\s*(books|references)\s*[\r\n]/i.test(exampleContent) && /(books|references)/i.test(exampleContent);
  if (formattedExample) return true;
  if (entry?.resourceContent === "mixed") return true;
  if (entry?.resourceContent === "references") return formattedExample;
  if (entry?.resourceContent) return false;
  return typeof exampleContent === "string" && exampleContent.trim().length >= 40;
  /* eslint-enable no-undef */
}

const REFERENCE_ITEM = /<li[^>]*>([\s\S]*?)<\/li>/gi;

function isReferenceItem(value) {
  const text = String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return /biblionumber=\d+|doi\.org|\b(?:19|20)\d{2}\b/i.test(text);
}

// Entries the instructor would count as references, excluding tool bullets.
function countReferenceEntries(value) {
  if (Array.isArray(value)) return value.length;
  const text = String(value ?? "");
  const items = [...text.matchAll(REFERENCE_ITEM)];
  if (items.length > 0) return items.filter(match => isReferenceItem(match[1])).length;
  return text.split(/\r?\n/).filter(line => line.trim().length > 20 && isReferenceItem(line)).length;
}

// Remove reference items from the end, never tool bullets or group headings.
function trimReferenceEntries(value, limit) {
  if (typeof value !== "string" || !Number.isInteger(limit) || limit < 0) return value;
  const items = [...value.matchAll(REFERENCE_ITEM)];
  if (items.length === 0) {
    const lines = value.split(/\r?\n/);
    let count = lines.filter(isReferenceItem).length;
    if (count <= limit) return value;
    for (let index = lines.length - 1; index >= 0 && count > limit; index -= 1) {
      if (!isReferenceItem(lines[index])) continue;
      lines.splice(index, 1);
      count -= 1;
    }
    return lines.join("\n");
  }
  let count = items.filter(match => isReferenceItem(match[1])).length;
  if (count <= limit) return value;
  let trimmed = value;
  for (let index = items.length - 1; index >= 0 && count > limit; index -= 1) {
    if (!isReferenceItem(items[index][1])) continue;
    trimmed = trimmed.slice(0, items[index].index) + trimmed.slice(items[index].index + items[index][0].length);
    count -= 1;
  }
  return trimmed;
}

// Expand selections before coverage validation counts citations and sources.
function resolveReferenceSelections(keys, result, toolTexts, referenceEvidenceByKey = {}) {
  const entries = parseCatalogEntries(toolTexts);
  for (const key of keys) {
    if (typeof result[key] !== "string") continue;
    const resolved = resolveRefIdSelection(result[key], entries, referenceEvidenceByKey[key] ??= []);
    if (resolved !== null) result[key] = resolved;
  }
}

/**
 * Unconditional idempotent repair: a clean verification can still carry
 * duplicate lines or metadata drift. Normalizes each grounded line to its
 * catalog citation and keeps grounded, relevant, unique lines.
 * @returns {object|null} repair summary or null
 */
async function repairNormalizingReferences(chunk, result, toolTexts, planTopics, repairSubject, entryByName, options = {}) {
  return repairReferencesFromCatalog(chunk, result, toolTexts, [], planTopics, repairSubject, entryByName, options);
}

/**
 * Categorized reference variables (tools + References groups): the model
 * sometimes emits only the Tools group or a placeholder References sentence.
 * Rebuild the References group from the catalog pool; repair's HTML branch
 * appends it to the existing Tools markup and regroups misplaced bullets.
 */
async function rebuildCategorizedReferenceGroups(referenceKeys, entryByName, result, toolTexts, planTopics, repairSubject, options = {}) {
  for (const key of referenceKeys) {
    const entry = entryByName.get(key);
    if (!hasTemplateExampleContent(entry)) continue;
    if (typeof result[key] !== "string") continue;
    // A section already carrying at least the campus-minimum number of
    // campus-linked books is grouped well enough to skip the rebuild repair.
    const bookCount = (result[key].match(/biblionumber=\d+/g) ?? []).length;
    const hasGroups = findReferenceCategories(result[key]).length > 0;
    if (bookCount >= KOHA_MIN_CITES && hasGroups) continue;
    await repairReferencesFromCatalog(
      { keys: [key], name: "references" },
      result,
      toolTexts,
      [],
      planTopics,
      repairSubject,
      entryByName,
      options,
    );
  }
}

/**
 * Humanize citation author spans LAST, after all grounding/alignment passes:
 * shortening happens on the final text and must not interfere with
 * verification (only author spans change; titles, years, URLs stay as
 * verified). Runs outside grounding try-blocks so an outage never ships raw
 * MARC author soup.
 */
function humanizeReferenceKeys(keys, result) {
  for (const key of keys) {
    if (typeof result[key] === "string") {
      result[key] = humanizeReferenceEntries(result[key]);
      // F3: a catalog-rebuilt single-list cell is re-rendered into the exact
      // Books-list shape (reference-repair.js:867 is outside the allowed file
      // set, so canonicalization lands here, on the same write path).
      if (/<ul\b/i.test(result[key])) result[key] = canonicalizeBooksList(result[key]);
    }
  }
}

// Refusal messages name the rejected line and the permitted set so the
// instructor can act on the refusal. Only server-computed facts are used: the
// emitted citation text, the guard's own resolution result, and the permitted
// record titles. Model prose never enters these messages.
const REFUSAL_LINE_LIMIT = 160;
const REFUSAL_TITLE_LIMIT = 3;

// Cell text and model-emitted citation lines reach these messages with the
// document's presentation still attached: `<p><span>Weeks 4</span>…` and
// `Routing &amp; Switching`. Refusals must read as plain text ("Weeks 4-5
// (row 3)"), so decode entities and drop markup at the single interpolation
// boundary instead of changing every message builder. The verified records
// themselves keep the canonical title; only the human-readable copy is cleaned.
const MESSAGE_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " ", "#160": " " };

function decodeMessageEntities(value) {
  return String(value ?? "").replace(/&(#(?:x[0-9a-f]+|\d+)|[a-z]+);/giu, (match, name) => {
    const key = name.toLowerCase();
    if (Object.hasOwn(MESSAGE_ENTITIES, key)) return MESSAGE_ENTITIES[key];
    if (!key.startsWith("#")) return match;
    const codePoint = key.startsWith("#x") ? Number.parseInt(key.slice(2), 16) : Number.parseInt(key.slice(1), 10);
    return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
  });
}

function messagePlainText(value) {
  return decodeMessageEntities(String(value ?? ""))
    .replace(/<br\s*\/?>/giu, " ")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/giu, " ")
    .replace(/<[^>]*>/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function quoteRefusalLine(line) {
  const text = messagePlainText(line);
  const shown = text.length > REFUSAL_LINE_LIMIT ? `${text.slice(0, REFUSAL_LINE_LIMIT - 1)}…` : text;
  return `"${shown}"`;
}

// Bounded, de-duplicated title list: "A", "A" and "B", or "A", "B" and 2 more.
function formatPermittedTitles(titles) {
  const unique = [...new Set((titles ?? []).map(title => decodeMessageEntities(String(title ?? "")).trim()).filter(Boolean))];
  if (!unique.length) return "";
  const shown = unique.slice(0, REFUSAL_TITLE_LIMIT).map(title => `"${title}"`);
  const rest = unique.length - shown.length;
  if (rest <= 0) return shown.join(", ").replace(/, ([^,]*)$/u, " and $1");
  return `${shown.join(", ")} and ${rest} more`;
}

// "Week 5", "Week 5 (row 5)" (1-based row, matching the existing row events),
// or "Row 5" when the plan has no week column.
function describeRefusalRow(weekField, rowIndex, row) {
  const week = weekField ? messagePlainText(row?.[weekField]).replace(/\s*[-–]\s*/gu, "-") : "";
  const rowLabel = `row ${rowIndex + 1}`;
  if (!week) return `Row ${rowIndex + 1}`;
  return /^weeks?\b/i.test(week) ? `${week.charAt(0).toUpperCase()}${week.slice(1)} (${rowLabel})` : `Week ${week} (${rowLabel})`;
}

function selectedTitleFor(book) {
  return book?.title ? `"${decodeMessageEntities(String(book.title).trim())}"` : "a catalog record without a title";
}

// The fixed option set of the partial-fulfillment question. A closed enum, so
// the client can never drift from the server's own vocabulary. `include_anyway`
// is the §49 instructor override: it is offered ONLY on the evidence-refused
// (`unsupported_selection`) card, never as a general citation bypass.
const UNSUPPORTED_SELECTION_OPTIONS = Object.freeze(["exclude", "move_to_additional", "include_anyway"]);

/**
 * Build the structured follow-up for a partial weekly fulfillment: N citations
 * were requested, M < N were matched to supported evidence. The unsupported
 * remainder is derived from data already in scope — the requested citation
 * lines resolved to catalog records, and the books the planner actually
 * selected — never from a model call.
 *
 * A requested line is "unsupported" when the planner did not select the record
 * it resolves to. An unresolvable line cannot be named as a book, so it is left
 * out rather than invented; when no unsupported book can be named there is no
 * question to ask and null is returned.
 *
 * @returns {{kind: "unsupported_selection", bookIds: string[], supportedBookIds: string[],
 *   reason: "requested_addition_count_unmet", options: string[], titles: Record<string, string>} | null}
 */
// §74 — deterministic gate reasons (title_not_explicit, topic_term_absent) are
// carried on the zero-match question's group metadata. Bounded and deduped so a
// diagnostic can never become an evidence or identity channel.
function normalizeGateDiagnostics(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const entries = [];
  for (const entry of value) {
    const bookId = String(entry?.bookId ?? "");
    const basis = String(entry?.basis ?? "");
    const reason = String(entry?.reason ?? "");
    if (!bookId || !basis || !reason) continue;
    const key = `${bookId}\u0000${basis}\u0000${reason}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ bookId, basis, reason });
    if (entries.length >= 12) break;
  }
  return entries;
}

// §151 — consolidated per-week override question for a full/auto exclusive run.
// The general exclusive flow has no explicit per-week request, so the ordinary
// `unsupported_selection` card never appears: unsupported weeks are simply
// empty. This question is derived ONLY from the evidence review already stored
// on the proposal's reference rows: a selected book must have been judged on
// that row (`suitableReadings`) and found not suitable. Catalog candidates the
// instructor never selected can never become a target, and a supported row is
// never offered for an override.
const OVERRIDE_TARGETS_MAX = 12;

function weekLabelFromTimeFrame(value) {
  const text = String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const match = text.match(/\bweeks?\s*\d+(?:\s*[-–]\s*\d+)?\b/i);
  if (match) return match[0].replace(/\s*[-–]\s*/g, "-");
  return text.slice(0, 48);
}

// §151 — resolve the answered target's week label against the ROWS AS
// GENERATED in this run. Row indices are not stable when the model regenerates
// an empty draft; the week label is the identity the instructor answered.
function scopedRowsFromOverrideWeek({ week = "", rows = [], weekField = "" } = {}) {
  const match = String(week).replace(/<[^>]*>/g, " ").match(/\bweeks?\s*(\d+)(?:\s*[-–]\s*(\d+))?\b/i);
  if (!match || !weekField) return [];
  const start = Number(match[1]);
  const end = Number(match[2] ?? match[1]);
  return rows.flatMap((row, index) => {
    const span = weekSpanFrom(row?.[weekField]);
    return span && span.start <= end && start <= span.end ? [index] : [];
  });
}

function buildSelectedBookOverrideQuestion({ groups = [], selectedBooks = [], exclusiveBooks = false } = {}) {
  if (!exclusiveBooks || !Array.isArray(selectedBooks) || !selectedBooks.length) return null;
  const selected = new Map();
  for (const book of selectedBooks) {
    if (!book?.id || selected.has(book.id)) continue;
    selected.set(book.id, book.title ? decodeMessageEntities(String(book.title).trim()) : null);
  }
  if (!selected.size) return null;
  const targets = [];
  const supported = new Set();
  for (const group of groups) {
    const review = group?.metadata?.referenceReview;
    if (!Array.isArray(review)) continue;
    const mappings = Array.isArray(group?.metadata?.referenceMapping) ? group.metadata.referenceMapping : [];
    const changes = Array.isArray(group?.changes) ? group.changes : [];
    for (const row of review) {
      const rowIndex = Number(row?.rowIndex);
      if (!Number.isInteger(rowIndex) || rowIndex < 0) continue;
      const mapping = mappings.find(item => Number(item?.rowIndex) === rowIndex);
      for (const source of mapping?.sources ?? []) {
        if (source?.bookId && selected.has(source.bookId)) supported.add(source.bookId);
      }
      const flagged = new Map();
      for (const reading of Array.isArray(row.suitableReadings) ? row.suitableReadings : []) {
        const id = reading?.sourceId;
        if (!selected.has(id) || flagged.has(id)) continue;
        if (!["not_suitable", "unavailable"].includes(reading.verdict)) continue;
        flagged.set(id, reading.title ? decodeMessageEntities(String(reading.title).trim()) : selected.get(id) || id);
      }
      if (!flagged.size || targets.some(target => target.rowIndex === rowIndex)) continue;
      const timeFrame = changes[rowIndex]?.time_frame ?? mapping?.time_frame ?? "";
      const week = weekLabelFromTimeFrame(timeFrame) || `Row ${rowIndex + 1}`;
      targets.push({ rowIndex, week, bookIds: [...flagged.keys()], titles: Object.fromEntries(flagged) });
      if (targets.length >= OVERRIDE_TARGETS_MAX) break;
    }
    if (targets.length >= OVERRIDE_TARGETS_MAX) break;
  }
  if (!targets.length) return null;
  const bookIds = [...new Set(targets.flatMap(target => target.bookIds))];
  return {
    kind: "unsupported_selection",
    bookIds,
    supportedBookIds: [...supported],
    reason: "requested_addition_count_unmet",
    options: [...UNSUPPORTED_SELECTION_OPTIONS],
    titles: Object.fromEntries(targets.flatMap(target => Object.entries(target.titles))),
    lines: [],
    selectionSource: "instructor",
    targets,
  };
}

function buildUnsupportedSelectionQuestion({ requestedBooks = [], sources = [], requestedLines = [], gateDiagnostics = [], selectionSource = "instructor" } = {}) {
  const gateReasons = normalizeGateDiagnostics(gateDiagnostics);
  const supportedBookIds = [...new Set(sources.map(source => source?.bookId).filter(Boolean))];
  const supported = new Set(supportedBookIds);
  const unsupported = new Map();
  for (const book of requestedBooks) {
    if (!book?.id || supported.has(book.id) || unsupported.has(book.id)) continue;
    unsupported.set(book.id, book.title ? decodeMessageEntities(String(book.title).trim()) : null);
  }
  if (!unsupported.size) return null;
  return {
    kind: "unsupported_selection",
    bookIds: [...unsupported.keys()],
    supportedBookIds,
    reason: "requested_addition_count_unmet",
    options: [...UNSUPPORTED_SELECTION_OPTIONS],
    titles: Object.fromEntries([...unsupported].filter(([, title]) => title)),
    // The requested lines with no supported match, already truncated to the
    // refusal-message limit. Not a book identity: shown so the instructor can
    // see what was asked for even when it resolved to no catalog record.
    lines: requestedLines.filter(line => typeof line === "string" && line.trim()).map(line => String(line).trim().slice(0, 240)),
    ...(gateReasons.length ? { gateDiagnostics: gateReasons } : {}),
    // §79 — the renderer must not call a model-attached candidate a "selected
    // book". Genuine instructor selections stay byte-identical.
    selectionSource: selectionSource === "candidate" ? "candidate" : "instructor",
  };
}

/**
 * §81 — the bounded value-generation path attaches an `unsupported_selection`
 * question for selected books the model did not EMIT at all (they are absent
 * from the proposed cell). The finalizer below only sees the emitted books, so
 * its own question names a different subset. Carry the engine's missing book
 * ids into the gate's requested set, resolved against the genuine instructor
 * selection, so the one persisted card names EVERY selected book that did not
 * make it (e.g. an evidence-refused Oates plus an omitted Requirements
 * Engineering). `sources` — and therefore `supportedBookIds` — still comes
 * only from the judge's mapping: no evidence verdict is changed here.
 */
function withEngineMissingBooks({ requestedBooks = [], engineClarification = null, selectedBooks = [] } = {}) {
  if (!engineClarification || !Array.isArray(engineClarification.bookIds)) return requestedBooks;
  const merged = [...requestedBooks];
  const ids = new Set(merged.map(book => book?.id).filter(Boolean));
  for (const id of engineClarification.bookIds) {
    if (!id || ids.has(id)) continue;
    const selected = selectedBooks.find(book => book?.id === id);
    if (!selected) continue;
    ids.add(id);
    merged.push(selected);
  }
  return merged;
}

/**
 * §78/M3 — which books a zero-match question may name. With a genuine
 * instructor selection the model-attached books are the requested selection.
 * With NO selection they are only proposals: name the candidates the gate
 * actually judged and refused, resolved against the verified registry. If the
 * gate judged nobody, return [] and the honest refusal stays a refusal.
 */
function zeroMatchQuestionBooks({ plannerBooks = [], gateDiagnostics = [], registryBooks = [], noInstructorSelection = false } = {}) {
  if (!noInstructorSelection) return plannerBooks;
  const judgedIds = [...new Set(gateDiagnostics.map(entry => entry?.bookId).filter(Boolean))];
  const judged = judgedIds.map(id => registryBooks.find(book => book.id === id)).filter(Boolean);
  // No gate diagnostics means the gate recorded no refusal reasons. The
  // model-attached books are still candidates (never "selected books"): name
  // them so the override card stays reachable, and let the caller's flag keep
  // the wording honest.
  return judged.length ? judged : plannerBooks;
}

function clarificationEventText(question) {
  const count = question.bookIds.length;
  const noun = question.noInstructorSelection ? "candidate book" : "selected book";
  return `${count} ${noun}${count === 1 ? " could" : "s could"} not be supported by the evidence review and ${count === 1 ? "is" : "are"} carried as a question on the proposal. The supported citations are proposed as normal.`;
}

/**
 * Rewrite document-operation payloads so the applied cell equals the supported
 * citation cell the mapping records. Operation groups keep proposed cell text
 * in `changes.values[].value.text` rather than in row-keyed changes, so a
 * partial match must rewrite those payloads too or the review would insert a
 * citation the planner did not support.
 *
 * Two things must leave the payload: the refused lines, and any supported line
 * the cell ALREADY holds. The operations engine appends (`old + separator +
 * added`), so re-sending a line that is already present duplicates it and the
 * post-apply cell no longer hashes to `citationCellHash` — the apply path then
 * reports the selection as stale.
 *
 * When nothing is left to insert the operation itself is removed: an empty
 * `insert_text` payload is rejected ("Inserted text must not be empty"), while
 * an empty operation list leaves the cell untouched — which is exactly the
 * supported cell when the draft already cites every supported source.
 *
 * @param {object} changes  the group's `changes` (values[] payloads)
 * @param {string[]} supportedCitations  the supported cell's lines, in order
 * @param {string[]} requestedCitations  every requested line, supported or not
 * @param {string[]} [priorCitations]  lines the pre-edit cell already contains
 * @returns {string[]} ids of operations that no longer insert anything
 */
function stripUnsupportedOperationLines(changes, supportedCitations, requestedCitations, priorCitations = []) {
  const { citationLinesFromReferenceText, extractCatalogLinkId } = require("../references/citation-matching");
  if (!Array.isArray(changes?.values)) return [];
  // Allow-list, not deny-list: the payload may carry a line in any rendering
  // (the model's requested text, a restyled line, a resolved citation), so the
  // only safe rule is "keep what the planner supported". `requestedCitations`
  // is accepted for call-site clarity but the supported set decides.
  const supported = new Set(supportedCitations);
  // §83: the planner's `renderedCitations` are humanized ("Russ-Eft et al."),
  // but the model copies the raw catalog line ("Russ-Eft, Darlene F, ...")
  // into the operation payload. The URL is the authoritative identity signal
  // in BOTH renderings, so resolve through the catalog link id without
  // rewriting the payload line: its exact bytes are what the mapping's
  // `citationCellHash` was computed from. Only an id carried by EXACTLY ONE
  // supported citation is usable; a duplicated id is ambiguous and falls
  // back to byte-exact matching, never a fuzzy keep. The zero-match branch
  // passes [] deliberately, so both lookups stay empty and it cannot keep a
  // line it used to refuse.
  const supportedIdCounts = new Map();
  for (const citation of supportedCitations) {
    const id = extractCatalogLinkId(citation);
    if (id) supportedIdCounts.set(id, (supportedIdCounts.get(id) ?? 0) + 1);
  }
  const supportedIds = new Set([...supportedIdCounts].filter(([, count]) => count === 1).map(([id]) => id));
  const prior = new Set(priorCitations);
  const emptied = [];
  changes.values = changes.values.filter(payload => {
    // The operations engine emits either a plain replacement string or a
    // { text, marks } rich-text value, depending on how the cell was authored.
    const isRich = Boolean(payload?.value && typeof payload.value === "object" && typeof payload.value.text === "string");
    const text = isRich ? payload.value.text : typeof payload?.value === "string" ? payload.value : null;
    if (typeof text !== "string") return true;
    const seenIds = new Set();
    const kept = citationLinesFromReferenceText(text).filter(line => {
      if (prior.has(line)) return false;
      if (supported.has(line)) {
        const exactId = extractCatalogLinkId(line);
        if (exactId) seenIds.add(exactId);
        return true;
      }
      const id = extractCatalogLinkId(line);
      // A line with no catalog id can only survive the byte-exact match above.
      // A payload that repeats one catalog id keeps only its FIRST line: the
      // engine APPENDS the payload, so two lines for the same book would
      // duplicate the citation and break the mapping's citationCellHash.
      if (!id || !supportedIds.has(id) || seenIds.has(id)) return false;
      seenIds.add(id);
      return true;
    });
    if (!kept.length) {
      if (payload.operationId) emptied.push(payload.operationId);
      return false;
    }
    payload.value = isRich ? { ...payload.value, text: kept.join("\n") } : kept.join("\n");
    return true;
  });
  return emptied;
}

/**
 * Rewrite the review instruction of every surviving document operation so it
 * names only the citations the planner supported.
 *
 * The model writes each operation's `instruction` from the instructor's request
 * before any citation is planned, so on a partial match it still names the
 * refused book (live gate run 2: 345 bytes naming the unsupported record). The
 * instruction is not an apply input — the operations engine executes
 * `changes.values`, and value generation already ran — but it is what the
 * proposal review shows and what the job/proposal metadata persists. Rebuild it
 * from the server-verified supported lines so the reviewed proposal never
 * advertises a citation it does not deliver. No model call is made.
 *
 * The rewrite must run while the operation is still authorized: the partial
 * path removes an operation whose payload was emptied, and the caller then
 * filters it out of `authorization.operations`. Rewriting afterwards found an
 * empty list and returned, leaving the stale model prose in the copy the job
 * persists (live re-gate 2026-11-17: 3/3 runs).
 *
 * `metadata.operations` is the persisted review copy, built in `operation-run`
 * from the authorization BEFORE finalization. It is rebuilt here from the live
 * authorization so the two structures cannot disagree: same ids, same order,
 * same instruction. An operation the caller removed from the authorization is
 * therefore removed from the metadata too — the instructor never sees an
 * operation the proposal does not carry.
 *
 * @param {object} group  the group whose operations are being reviewed
 * @param {string[]} supportedCitations  the supported cell's lines, in order
 * @param {string[]} [priorCitations]  lines the pre-edit cell already contains
 */
function rewritePartialOperationInstructions(group, supportedCitations, priorCitations = []) {
  const operations = group?.authorization?.operations;
  if (!Array.isArray(operations) || !operations.length) return;
  const prior = new Set(priorCitations);
  const appended = (supportedCitations ?? []).filter(line => typeof line === "string" && line.trim() && !prior.has(line));
  const instruction = appended.length
    ? `Append exactly these citations to the references cell, one per line, preserving existing lines:\n${appended.join("\n")}`
    : "No citation is added: the references cell already cites every supported source. Only the unsupported selection is carried as a question.";
  for (const operation of operations) operation.instruction = instruction;
  if (Array.isArray(group.metadata?.operations)) {
    const byId = new Map(operations.map(operation => [operation.id, operation]));
    group.metadata.operations = group.metadata.operations
      .filter(operation => byId.has(operation.id))
      .map(operation => ({ ...operation, instruction: byId.get(operation.id).instruction }));
  }
}

/**
 * Rebuild the persisted `metadata.operations` review copy from the group's
 * live authorization. `operation-run` snapshots the authorization into
 * `metadata.operations` before the finalizer runs, so any later change to the
 * authorization (a partial match removing an emptied operation, a rewritten
 * instruction) leaves the snapshot stale — and the snapshot is what the job
 * and the proposal persist. `location` is carried over by id; an operation the
 * authorization no longer lists is dropped, so the two lists always agree.
 *
 * @param {object} group  the group whose persisted review copy is re-synced
 */
function syncOperationReviewMetadata(group) {
  const operations = group?.authorization?.operations;
  if (!Array.isArray(operations) || !Array.isArray(group?.metadata?.operations)) return;
  const byId = new Map(group.metadata.operations.map(operation => [operation.id, operation]));
  group.metadata.operations = operations.map(operation => {
    const persisted = byId.get(operation.id);
    // Same field set `operation-run` persists; absent fields stay absent.
    const entry = { id: operation.id, kind: operation.kind };
    if (operation.targetId !== undefined) entry.targetId = operation.targetId;
    entry.instruction = operation.instruction;
    entry.dependsOn = operation.dependsOn ?? [];
    if (persisted && Object.hasOwn(persisted, "location")) entry.location = persisted.location;
    return entry;
  });
}

/**
 * Merge questions produced by several rows into one proposal-level question.
 * Ids are deduped and the option list is the server's fixed set.
 */
function mergeUnsupportedSelectionQuestions(questions) {
  const present = (questions ?? []).filter(Boolean);
  if (!present.length) return null;
  const titles = {};
  for (const question of present) Object.assign(titles, question.titles ?? {});
  const gateReasons = normalizeGateDiagnostics(present.flatMap(question => question.gateDiagnostics ?? []));
  // §79 — the source flag must survive the merge. The live C1 question lost
  // `noInstructorSelection` here, which is why the card called model-attached
  // candidates "selected books". Mixed sources fall back to "instructor";
  // the honest "candidate" wording applies only when every row agrees.
  const candidateSource = present.every(question => question.selectionSource === "candidate" || question.noInstructorSelection === true);
  return {
    kind: "unsupported_selection",
    bookIds: [...new Set(present.flatMap(question => question.bookIds))],
    supportedBookIds: [...new Set(present.flatMap(question => question.supportedBookIds))],
    reason: "requested_addition_count_unmet",
    options: [...UNSUPPORTED_SELECTION_OPTIONS],
    titles,
    lines: [...new Set(present.flatMap(question => question.lines ?? []))],
    ...(gateReasons.length ? { gateDiagnostics: gateReasons } : {}),
    selectionSource: candidateSource ? "candidate" : "instructor",
    ...(candidateSource ? { noInstructorSelection: true } : {}),
  };
}

/**
 * §102 / GLM H1 — resolve an OVER-match in a scoped, no-selection week add.
 *
 * The widened (K=5) week-gap can verify MORE sources than the instructor
 * requested ("add a citation to week 6-7" -> 3 verified). That is success, not
 * a count mismatch. Cap the mapping to exactly the requested count and return
 * the verified-but-not-requested remainder for a NON-BLOCKING note.
 *
 * Deterministic pick rule (same inputs -> same pick): sources already emitted
 * in the model's cell (or retained from the prior cell) are kept FIRST, in the
 * verified pool's existing rank order; any unfilled slots then come from the
 * remaining verified pool in that same rank order. Keeping the requested
 * sources first guarantees the applied cell never loses authored content and
 * the document-operation payload still contains every line it must append.
 *
 * The mapping is rebuilt in place so every contract invariant stays intact:
 * assignments/evidence follow the kept sources, gaps are recomputed against
 * the remaining coverage, and the cell hash describes the capped cell.
 *
 * @returns {{cell: string, keptCitations: string[], keptSources: object[], extra: object[]}}
 */
function capOverMatchedMapping({ mapping, expectedSourceCount, requestedCitations = [], priorCitations = [], cellLines = [] }) {
  const { extractCatalogLinkId } = require("../references/citation-matching");
  const { citationCellHash, isUnitGap, rowStatusFromCoverage } = require("../references/topic-citation-bindings");
  const requestedIds = new Set([...requestedCitations, ...priorCitations]
    .map(line => extractCatalogLinkId(line)).filter(Boolean));
  // The operations engine appends the model's ORIGINAL line text, so the
  // capped cell/hash must use it (the planner's humanized rendering is kept in
  // `renderedCitations`, exactly as in the unchanged exact-match path).
  const rawById = new Map();
  for (const line of [...priorCitations, ...cellLines]) {
    const id = extractCatalogLinkId(line);
    if (id && !rawById.has(id)) rawById.set(id, String(line));
  }
  const indexed = (mapping.sources ?? []).map((source, index) => ({ source, index,
    citation: String(mapping.renderedCitations?.[index] ?? "") }));
  // Two stable filters (not a sort): rank order inside each group is untouched.
  const ordered = [
    ...indexed.filter(entry => requestedIds.has(entry.source.citationId)),
    ...indexed.filter(entry => !requestedIds.has(entry.source.citationId)),
  ];
  const kept = ordered.slice(0, expectedSourceCount);
  const extra = ordered.slice(expectedSourceCount);
  const keptIds = new Set(kept.map(entry => entry.source.sourceId));
  const keptEvidenceIds = new Set();
  mapping.assignments = (mapping.assignments ?? []).filter(edge => {
    if (!keptIds.has(edge.sourceId)) return false;
    keptEvidenceIds.add(edge.evidenceId);
    return true;
  });
  mapping.evidence = (mapping.evidence ?? []).filter(item => keptEvidenceIds.has(item.evidenceId));
  if (Array.isArray(mapping.suitableReadings)) {
    mapping.suitableReadings = mapping.suitableReadings.filter(reading => keptIds.has(reading.sourceId));
  }
  const covered = new Set(mapping.assignments.map(edge => edge.componentId));
  const recorded = new Set((mapping.gaps ?? []).filter(gap => !isUnitGap(gap)).map(gap => gap.componentId));
  for (const topic of mapping.topics ?? []) {
    for (const component of topic.components ?? []) {
      if (covered.has(component.id) || recorded.has(component.id)) continue;
      mapping.gaps.push({ componentId: component.id, phrase: component.phrase,
        status: "unsupported", reason: "verified_source_not_requested" });
      recorded.add(component.id);
    }
  }
  // v6 — a whole-component gap is still dropped when the component is covered.
  // A per-unit gap is not: it survives on its covered component (conservative:
  // this path cannot re-judge the unit) so the row cannot flip back to complete.
  mapping.gaps = mapping.gaps.filter(gap => isUnitGap(gap) ? covered.has(gap.componentId) : !covered.has(gap.componentId));
  mapping.status = rowStatusFromCoverage({ gaps: mapping.gaps, assignments: mapping.assignments });
  const cellCitations = kept.map(entry => rawById.get(entry.source.citationId) ?? entry.citation);
  mapping.sources = kept.map(entry => entry.source);
  mapping.renderedCitations = kept.map(entry => entry.citation);
  const cell = joinReferenceLines(cellCitations);
  mapping.renderedCell = cell;
  mapping.citationCellHash = citationCellHash(cell);
  return { cell, keptCitations: mapping.renderedCitations, cellCitations, keptSources: mapping.sources, extra };
}

/**
 * Catalog honesty backstop: zero parseable catalog entries across every
 * lookupBook result (absent tool, outage, empty results) means reference
 * entries are unverifiable memory output. Fail closed to an honest empty
 * section. Template-example variables are exempt.
 */
function clearUnverifiableReferencesOnOutage(referenceEntries, result, { toolTexts, logLabel, onEvent = null }) {
  // FIX B (b): deterministic rubric table alignment runs on the same shared
  // post-generation choke point, before the catalog-outage early return.
  normalizeDeterministicOutputFormatting(referenceEntries, result);
  if (parseCatalogEntries(toolTexts).length > 0) return false;
  let clearedAny = false;
  for (const entry of referenceEntries) {
    const key = entry?.name;
    if (!key || !entry.isReferenceLike || entry.resourceContent === "tools") continue;
    if (hasTemplateExampleContent(entry)) continue;
    const value = result[key];
    const hasContent =
      typeof value === "string" ? value.trim().length > 0 : Array.isArray(value) && value.length > 0;
    if (!hasContent) continue;
    console.warn(`[${logLabel}] catalog delivered 0 entries across ${toolTexts.length} lookupBook results; clearing unverifiable references (${key})`);
    result[key] = typeof value === "string" ? "" : [];
    result.__referencesClearedByOutage = true;
    clearedAny = true;
  }
  if (clearedAny) onEvent?.("grounding_gap", "Library catalog search was unavailable. The references list was left empty to prevent unverified entries.");
  return clearedAny;
}

/**
 * The course subject every citation decision in this request is keyed on.
 * Retained catalog evidence, the drafting tool and the planner must agree on it
 * exactly: the evidence store partitions by a fingerprint of this triple, so a
 * tool that retained under the saved description while the planner read under
 * the generated one would find an empty pool and silently re-search everything.
 */
function citationCourseSubjectFrom(entries, working = {}, currentContents = {}, course = null) {
  const courseSubject = {
    title: course?.title ?? null,
    code: course?.courseCode ?? null,
    description: course?.description ?? null,
  };
  const descriptionEntry = (entries ?? []).find(entry => entry.binding === "course_description" || entry.semantic?.role === "course_description");
  if (descriptionEntry) courseSubject.description = working?.[descriptionEntry.name] ?? currentContents?.[descriptionEntry.name] ?? courseSubject.description;
  return courseSubject;
}

/**
 * A restyle ("keep the same sources") regenerates a weekly cell from the
 * sources it already cited. The planner re-assesses those sources as if they
 * were new: an evidence review that cannot re-anchor a quote downgrades a
 * prior verdict to unsupported, and the planner then omits that source from
 * the mapping — silently DROPPING already-accepted content (BUG-1, live job
 * 21d16aeddfe6cec15008bc22). Prior citations are not additions: a downgrade
 * may withhold a NEW source, but it is never permission to delete a source the
 * cell already cited. "Exclusivity is not permission to delete" applies to
 * assessment downgrades too.
 *
 * Restore any prior source the planner dropped by reading the PRE-EDIT cell's
 * citation lines (always present in currentContents, unlike the client-stripped
 * `_referenceMapping`) and resolving them through the registry already built
 * from that cell. A restyled line that resolves to the same prior record is
 * re-emitted with a title-anchored credited edge — the planner's own
 * direct-phrase basis — so the retained identity flows through the prior-
 * resolution path, not the new-addition path. The exclusivity/exactness guards
 * keep working and a genuinely new source that failed assessment is never
 * re-introduced (it is not among the pre-edit cell's identities). M=0/M=N and
 * the clarification question are untouched — this runs only on a mapping that
 * already dropped a prior id.
 *
 * @returns {object|null} a patched, validated mapping or null if unchanged
 */
function retainDowngradedPriorSources({ mapping, previousRow, renderedCell, columns, registry, registryBooks = [] }) {
  const { citationLinesFromReferenceText, matchesFormattedCitation, extractCatalogLinkId } = require("../references/citation-matching");
  const { composeCatalogCitation } = require("../references/catalog-format");
  const { catalogCitationId, catalogCitationIds } = require("../references/citation-registry");
  const { validateRowMapping, citationCellHash, aggregateCoverage, catalogSourceFingerprint, isUnitGap } = require("../references/topic-citation-bindings");

  // Prior content is the cell's pre-edit citation lines — always present in
  // currentContents even though the client strips the server-owned mapping.
  const priorLines = citationLinesFromReferenceText(previousRow?.[columns.referencesField]);
  const presentIds = new Set((mapping.sources ?? []).filter(s => s.kind !== "web").map(s => s.bookId));
  if (!priorLines.length) return null;

  // Resolve the model's regenerated (restyled) cell lines to catalog records via
  // the registry already built from the pre-edit cell. This is the prior-
  // identity path (link/DOI or canonical matcher), never a fresh verdict.
  const renderedLines = citationLinesFromReferenceText(renderedCell);
  const lineBook = new Map();
  const allBooks = [...new Map([...(registryBooks ?? []), ...(registry?.books ?? [])].map(book => [book.id, book])).values()];
  const resolveLine = line => {
    if (registry?.byLine?.get(line)) return registry.byLine.get(line);
    const id = extractCatalogLinkId(line);
    let book = allBooks.find(record => record.id === id || (id && catalogCitationIds(record).includes(id)));
    if (!book) {
      book = allBooks.find(record => matchesFormattedCitation(line, {
        title: record.title, year: record.publishYear,
        citation: [composeCatalogCitation(record), ...(Array.isArray(record.sourceUrls) ? record.sourceUrls : [])].join(" "),
      }));
    }
    return book ?? null;
  };
  for (const line of renderedLines) {
    const book = resolveLine(line);
    if (book) lineBook.set(line, book);
  }
  // A prior line resolves to the record the cell already cited. The registry's
  // byLine keys are the pre-edit lines; fall back to the same identity match.
  const priorBook = new Map();
  for (const line of priorLines) {
    const book = registry?.byLine?.get(line) ?? resolveLine(line);
    if (book) priorBook.set(line, book);
  }

  // Any prior record missing from the mapping was dropped (a downgraded verdict)
  // while the model still emitted a restyled line for it. Restore it.
  const restore = [];
  for (const [line, book] of lineBook) {
    if (presentIds.has(book.id)) continue;
    if (![...priorBook.values()].some(prior => prior.id === book.id)) continue;
    restore.push({ book, line });
  }
  if (!restore.length) return null;

  const sources = [...(mapping.sources ?? [])];
  const evidence = [...(mapping.evidence ?? [])];
  const assignments = [...(mapping.assignments ?? [])];
  const existingEvidenceIds = new Set(evidence.map(item => item.evidenceId));
  const existingEdges = new Set(assignments.map(edge => `${edge.sourceId}\u0000${edge.componentId}`));
  const components = mapping.topics.flatMap(topic => topic.components);
  // Cover the same component(s) an existing credited source covers; a restyle
  // does not change which week the cell cites. A title-anchored evidence record
  // is the planner's own direct-phrase basis — honest for already-cited content.
  const anchorComponentId = assignments.find(edge => {
    const source = (mapping.sources ?? []).find(s => s.sourceId === edge.sourceId);
    return source?.role === "credited";
  })?.componentId ?? components[0]?.id;
  if (!anchorComponentId) return null;
  for (const { book } of restore) {
    const restoredLine = [...lineBook.entries()].find(([, record]) => record.id === book.id)?.[0] ?? "";
    sources.push({ kind: "catalog", sourceId: book.id, bookId: book.id,
      citationId: extractCatalogLinkId(restoredLine) ?? catalogCitationId(book), title: book.title,
      identityFingerprint: catalogSourceFingerprint(book), role: "credited",
      campus: Boolean(book.sourceTags?.includes("CSPC_LIBRARY")), inBibliography: false });
    const evidenceId = `retained:${book.id}`;
    if (!existingEvidenceIds.has(evidenceId)) {
      evidence.push({ evidenceId, sourceId: book.id, basis: "catalog_title",
        contentHash: "a".repeat(64), text: book.title, locator: null });
      existingEvidenceIds.add(evidenceId);
    }
    const edgeKey = `${book.id}\u0000${anchorComponentId}`;
    if (!existingEdges.has(edgeKey)) {
      assignments.push({ componentId: anchorComponentId, sourceId: book.id, evidenceId,
        basis: "catalog_title", method: "direct_phrase", quote: book.title });
      existingEdges.add(edgeKey);
    }
  }

  // Recompose the cell from the model's rendered lines so the requested style
  // and order are preserved, and every emitted line resolves to a source.
  const renderedCitations = [];
  for (const line of renderedLines) {
    const book = lineBook.get(line);
    if (!book) continue; // never emit an unresolved line
    if (!sources.some(source => source.kind !== "web" && source.bookId === book.id)) continue;
    if (!renderedCitations.includes(line)) renderedCitations.push(line);
  }
  // Keep any mapping citation whose identity is NOT already present among the
  // rendered lines (defensive; normally the model restyled every kept source).
  // A restyled line and the canonical line resolve to the same book, so adding
  // both would duplicate the source identity.
  const renderedBookIds = new Set([...lineBook.values()].map(book => book.id));
  for (const [index, line] of (mapping.renderedCitations ?? []).entries()) {
    const source = (mapping.sources ?? [])[index];
    if (source?.bookId && renderedBookIds.has(source.bookId)) continue;
    if (!renderedCitations.includes(line)) renderedCitations.push(line);
  }
  const orderedSources = renderedCitations.map(line => {
    const book = lineBook.get(line);
    if (book) return sources.find(source => source.kind !== "web" && source.bookId === book.id);
    const index = (mapping.renderedCitations ?? []).indexOf(line);
    return (mapping.sources ?? [])[index];
  });
  if (orderedSources.some(source => !source) || renderedCitations.length !== orderedSources.length) return null;

  const patched = { ...mapping, sources: orderedSources, evidence, assignments, renderedCitations };
  const cell = joinReferenceLines(renderedCitations);
  patched.renderedCell = cell;
  patched.citationCellHash = citationCellHash(cell);
  const { covered, uncovered } = aggregateCoverage(patched);
  const coveredComponents = new Set(covered);
  // v6 — keep a per-unit gap on its covered component: this repair path adds
  // prior sources, it never re-judges required-unit coverage, so dropping the
  // gap would silently restore `complete`. A whole-component gap still follows
  // the component's coverage exactly.
  patched.gaps = (patched.gaps ?? []).filter(gap => isUnitGap(gap)
    ? coveredComponents.has(gap.componentId) : !coveredComponents.has(gap.componentId));
  for (const id of uncovered) {
    if (patched.gaps.some(gap => gap.componentId === id && !isUnitGap(gap))) continue;
    patched.gaps.push({ componentId: id, phrase: components.find(item => item.id === id)?.phrase ?? id,
      status: "unsupported", reason: "prior_source_retained_after_downgrade" });
  }
  patched.status = !patched.gaps.length ? "complete" : patched.gaps.some(isUnitGap) ? "partial"
    : assignments.length ? "partial" : "unavailable";
  const validated = validateRowMapping(patched);
  return validated.ok ? validated.mapping : null;
}

/**
 * Entry-point parity for the citation contract (plan §5 phase 4): run the
 * component-level citation planner over every learning-plan loop the result
 * carries, after content scrubbing and before proposal groups are built.
 * Writes `row.referenceMapping` bindings and keeps weekly cells, bibliography
 * text and registry membership consistent. Shared by the chunked finalizer
 * caller and the single-call path.
 */
// The CARE-week prompt tells the model to write "N/A" in the non-content cells
// of consultation rows. Segment runs sometimes carry that placeholder into the
// references cell when no citation was planned for the row. A references cell
// must never be proposed as literal "N/A": keep the saved cell when there is
// one, otherwise leave it explicitly empty (the full-mode convention). Only
// whole-cell placeholders are touched; real or partially filled text is kept.
function isPlaceholderReferenceValue(value) {
  if (typeof value !== "string") return false;
  return messagePlainText(value).replace(/\.$/u, "").toUpperCase() === "N/A";
}

function dropPlaceholderReferenceCells(result, entries, currentContents = {}) {
  const { learningPlanColumnRoles } = require("../../templates");
  for (const entry of entries ?? []) {
    if (entry?.semantic?.role !== "learning_plan" || !Array.isArray(result?.[entry.name])) continue;
    const { referencesField } = learningPlanColumnRoles(entry);
    if (!referencesField) continue;
    const previousRows = currentContents?.[entry.name] ?? [];
    for (const [rowIndex, row] of result[entry.name].entries()) {
      if (!isPlaceholderReferenceValue(row?.[referencesField])) continue;
      const previous = row?._rowId ? previousRows.find(candidate => candidate?._rowId === row._rowId) ?? previousRows[rowIndex] : previousRows[rowIndex];
      const saved = previous?.[referencesField];
      row[referencesField] = typeof saved === "string" && !isPlaceholderReferenceValue(saved) ? saved : "";
    }
  }
}

/**
 * §102 / GLM M2 — an empty-instruction segment regeneration of a learning plan
 * has no named-week scope, so `scopedRowIndices` is empty and the week-gap
 * replay never targets the still-empty rows. Mirror the full path's bound:
 * the plan rows whose SAVED references cell was empty (never CARE rows).
 * Callers gate this to scoped (non-full), no-selection regenerations.
 */
function deriveEmptyInstructionSegmentRows({ columns, planRows = [], currentRows = [] }) {
  const { referencesField, careWeekField } = columns;
  if (!referencesField) return [];
  const isCare = row => Boolean(careWeekField) && Boolean(row?.[careWeekField]) &&
    String(row[careWeekField]).toLowerCase() !== "false";
  return planRows.flatMap((row, index) => {
    const previous = row?._rowId
      ? currentRows.find(item => item?._rowId === row._rowId) ?? (!currentRows[index]?._rowId ? currentRows[index] : undefined)
      : currentRows[index];
    if (isCare(row) || isCare(previous)) return [];
    const saved = String(previous?.[referencesField] ?? "").replace(/<[^>]*>/g, "").trim();
    return saved ? [] : [index];
  });
}

async function planSectionReferenceCitations(result, structure, { course = null, callModel = null, onEvent = null, currentContents = {}, instruction = "", allowedFields = null, allowedKeys = null, planKeys = null, preserveExistingCitations = [], citationRequest = null, referenceEvidenceByKey = {}, signal, assessmentRun, catalogEvidence, scheduledBlocks = [], citationPlans = new Map(), validationOnly = false, catalogAssisted = false, proposedBindingsByPlan = new Map(), declaredBindingsByPlan = new Map(), annotationTransport = "ok", priorityBookIds = [], exclusiveBooks = false, selectedBooks = [], yearFloor: explicitYearFloor, scopedRowIndices = null, overrideWeek = null, emptyInstructionSegment = false, fillMissingSegment = false, requestedConcepts: explicitRequestedConcepts = null } = {}) {
  signal?.throwIfAborted();
  const { learningPlanColumnRoles, allowsIndependentWeeklySources } = require("../../templates");
  const { planWeeklyCitations } = require("../references/topic-citation-planner");
  // v6 — the instructor's authoritative concepts are derived once here (or
  // supplied by a caller that already derived them) and carried into the week
  // requirement. An empty/absent option keeps the v5 planning shape.
  const requestedConcepts = Array.isArray(explicitRequestedConcepts)
    ? explicitRequestedConcepts : extractRequestedConcepts(instruction);
  const entries = [...(structure?.variables ?? []), ...(structure?.loops ?? [])];
  // `planKeys` narrows which learning-plan loops are re-planned independently
  // of `allowedKeys`, which also controls which reference sections may be
  // written. The scoped repaired-topic pass needs both: only repaired loops,
  // but the bibliography section their new citations belong to.
  const planLoops = entries.filter((entry) =>
    entry?.semantic?.confirmed === true && entry.semantic.role === "learning_plan" &&
    (!allowedKeys || allowedKeys.includes(entry.name)) &&
    (!planKeys || planKeys.includes(entry.name)) &&
    Array.isArray(result?.[entry.name]) && result[entry.name].length > 0 &&
    Boolean(learningPlanColumnRoles(entry).topicField) && Boolean(learningPlanColumnRoles(entry).referencesField) &&
    (!allowedFields || !allowedFields[entry.name]?.length || allowedFields[entry.name].includes(learningPlanColumnRoles(entry).referencesField)),
  );
  if ([...citationPlans.keys()].some(key => !planLoops.some(loop => loop.name === key))) {
    const { AppError } = require("../../../shared/utils/AppError");
    throw new AppError("The learning plan changed after source assignment. Regenerate the linked sections. Your saved content has not changed.", 422);
  }
  if (validationOnly && planLoops.some(loop => !citationPlans.has(loop.name))) {
    const { AppError } = require("../../../shared/utils/AppError");
    throw new AppError("The final learning plan has no established citation requirements. Regenerate the linked sections. Your saved content has not changed.", 422);
  }
  if (planLoops.length === 0) return null;
  assessmentRun ??= require("../references/citation-assessment-run").createCitationAssessmentRun({ signal });
  const referenceEntries = entries.filter(entry => entry.resourceContent !== "tools" &&
    (entry.resourceContent === "references" || entry.resourceContent === "mixed" || entry.semantic?.role === "references"));
  const sourceMembership = allowsIndependentWeeklySources(structure) ? "weekly" : "bibliography";
  const writableReferenceEntries = referenceEntries.filter(entry => (!allowedKeys || allowedKeys.includes(entry.name)) && typeof result?.[entry.name] === "string");
  const referenceKey = writableReferenceEntries[0]?.name ?? null;
  const working = structuredClone(result);
  const { citationLinesFromReferenceText } = require("../references/citation-matching");
  const bibliographyText = () => referenceEntries.map(entry => {
    const value = Object.hasOwn(working, entry.name) ? working[entry.name] : currentContents?.[entry.name];
    return typeof value === "string" ? citationLinesFromReferenceText(value).join("\n") : "";
  }).filter(Boolean).join("\n");
  let sourceRegistryText = [...new Set([bibliographyText(), ...(sourceMembership === "weekly" ?
    (structure.loops ?? []).filter(entry => entry.semantic?.role === "learning_plan").flatMap(entry => {
      const { referencesField } = learningPlanColumnRoles(entry);
      return (currentContents[entry.name] ?? []).flatMap(row => citationLinesFromReferenceText(row[referencesField]));
    }) : [])].filter(Boolean))].join("\n");
  const decisionCache = assessmentRun.decisionCache;
  const { citationPolicy, resolveCitationRequest } = require("../references/citation-policy");
  const request = citationRequest ?? citationPlans.get(planLoops[0].name)?.request ?? await resolveCitationRequest(instruction, callModel);
  const writableKeys = writableReferenceEntries.map(entry => entry.name);
  const policy = citationPolicy(request, writableKeys);
  // Catalog evidence is partitioned by the year floor, so the floor this pass
  // READS with must be the one the pool was RETAINED with. A literal window in
  // the instructor's instruction (referenceYearWindow) is enforced at retention
  // but is not necessarily inside the parsed policy; reading with the policy's
  // null would look in a different partition and silently see no books at all.
  const { referenceYearWindow } = require("./request-interpretation");
  // The policy already reconciled the model's reading with the literal parse
  // (citation-policy.resolveCitationRequest), so it is the single source of
  // truth here; the literal parse is only a last resort when no policy exists.
  const effectiveYearFloor = policy?.yearFloor ?? explicitYearFloor ?? referenceYearWindow(instruction);
  const initialBibliographyCount = citationLinesFromReferenceText(bibliographyText()).length;
  const courseSubject = citationCourseSubjectFrom(entries, working, currentContents, course);
  const { buildTopicRequirements, assertTopicRequirementsCurrent } = require("../references/plan-topics");
  const { fingerprint, courseContextFingerprint, validateRowMapping, citationCellHash } = require("../references/topic-citation-bindings");
  const { AppError } = require("../../../shared/utils/AppError");
  const contextHash = courseContextFingerprint(courseSubject);
  const cachedPlans = planLoops.map(loop => citationPlans.get(loop.name));
  if (cachedPlans.some(Boolean)) {
    // Finalization verifies the already selected graph. It must not launch a
    // second decomposition, discovery or judgment cycle to hide stale output.
    dropPlaceholderReferenceCells(result, planLoops, currentContents);
    for (const [index, loop] of planLoops.entries()) {
      const cached = cachedPlans[index];
      const columns = learningPlanColumnRoles(loop);
      if (!cached || cached.instruction !== instruction || cached.rowCount !== working[loop.name].length || cached.contextHash !== contextHash || cached.policyHash !== fingerprint(policy) ||
        cached.sourceMembership !== sourceMembership || cached.bibliographyHash !== fingerprint(sourceMembership === "weekly" ? null : bibliographyText())) {
        throw new AppError("The citation context or reference selection changed after source assignment. Regenerate the linked sections. Your saved content has not changed.", 422);
      }
      assertTopicRequirementsCurrent(cached.requirements, working[loop.name], columns);
      if (fingerprint(working[loop.name].map(row => citationCellHash(row[columns.referencesField]))) !== cached.citationCellsHash) {
        throw new AppError("The weekly citations changed after source assignment. Regenerate the linked sections. Your saved content has not changed.", 422);
      }
      if (working[loop.name].some((row, rowIndex) => row.referenceMapping && !cached.mappings.some(mapping => mapping.rowIndex === rowIndex))) {
        throw new AppError("The weekly citations changed after source assignment. Regenerate the linked sections. Your saved content has not changed.", 422);
      }
      // topicText is a derived copy of the topic cell HTML. The annotation
      // pass legitimately rewrites span markup in topic cells (and, via its
      // deep strip, in this copy) between planning and this validation, so
      // it must not participate in the mapping-identity fingerprint. Topic
      // identity itself is already enforced span-insensitively just above
      // by assertTopicRequirementsCurrent; every other mapping field
      // (sources, evidence, assignments, rendered citations, cell hash)
      // still compares byte-exact.
      const mappingFingerprint = (candidate) => {
        const rest = { ...(candidate ?? {}) };
        delete rest.topicText;
        return fingerprint(rest);
      };
      for (const mapping of cached.mappings) {
        const row = working[loop.name][mapping.rowIndex];
        const checked = validateRowMapping(row?.referenceMapping);
        if (!checked.ok || mappingFingerprint(checked.mapping) !== mappingFingerprint(mapping) || citationCellHash(row[columns.referencesField]) !== mapping.citationCellHash) {
          throw new AppError("The weekly citations changed after source assignment. Regenerate the linked sections. Your saved content has not changed.", 422);
        }
      }
    }
    return cachedPlans.map((cached, index) => ({ loop: planLoops[index].name, summary: cached.summary }));
  }
  // Weekly citations are not required to appear in a reference view. Retain
  // their exact selected records when another plan loop resolves the registry;
  // citation text alone can be ambiguous across editions or shared links.
  const weeklyEvidence = sourceMembership === "weekly" ? (structure.loops ?? [])
    .filter(loop => loop.semantic?.role === "learning_plan").flatMap(loop => {
      const { referencesField } = learningPlanColumnRoles(loop);
      return (currentContents[loop.name] ?? []).flatMap(row => {
        const checked = validateRowMapping(row._referenceMapping);
        return checked.ok && citationCellHash(row[referencesField]) === checked.mapping.citationCellHash
          ? checked.mapping.sources.flatMap((source, index) => source.kind === "web" ? [] :
            [{ bookId: source.bookId, renderedCitation: checked.mapping.renderedCitations[index] }]) : [];
      });
    }) : [];
  const planned = [];
  const completed = [];
  for (const loop of planLoops) {
    signal?.throwIfAborted();
    const columns = learningPlanColumnRoles(loop);
    const requirements = scheduledBlocks.find(schedule => schedule.planKey === loop.name)?.requirements ?? buildTopicRequirements(working[loop.name], columns);
    assertTopicRequirementsCurrent(requirements, working[loop.name], columns);
    // §102 / GLM M2 / §114: an explicit named-week scope always wins. Otherwise
    // a scoped no-selection regeneration derives the saved-empty, non-CARE row
    // bound whether its instruction is literally empty (§103) or a fill-empty
    // prose facet (§108 card). Scope only decides WHICH weeks; the rescue chain
    // itself is shared. Guard is learning-plan-only.
    const overrideScopedRows = overrideWeek
      ? scopedRowsFromOverrideWeek({ week: overrideWeek, rows: working[loop.name], weekField: columns.weekField })
      : [];
    const explicitScopedRows = overrideScopedRows.length ? overrideScopedRows : scopedRowIndices?.[loop.name];
    const effectiveScopedRows = Array.isArray(explicitScopedRows) && explicitScopedRows.length
      ? explicitScopedRows
      : (emptyInstructionSegment || fillMissingSegment) && loop.semantic?.role === "learning_plan" &&
        !exclusiveBooks && priorityBookIds.length === 0
        ? deriveEmptyInstructionSegmentRows({ columns, planRows: working[loop.name],
          currentRows: currentContents?.[loop.name] ?? [] })
        : null;
    // The planner rewrites each row's cell to its supported subset in place, so
    // capture the model's regenerated (restyle) lines first. A downgraded prior
    // source is restored from these lines, not from the planner's reduced cell.
    const generatedCellsByRow = new Map(working[loop.name].map((row, index) => [index, row?.[columns.referencesField]]));
    const { resolveCitationRegistry } = require("../references/citation-registry");
    const registry = await resolveCitationRegistry(sourceMembership === "weekly" ? sourceRegistryText : bibliographyText(), [], undefined,
      [...Object.values(referenceEvidenceByKey).flat(), ...weeklyEvidence]);
    if (sourceMembership === "weekly") sourceRegistryText = [...registry.byLine.keys()].join("\n");
    for (const entry of writableReferenceEntries) {
      referenceEvidenceByKey[entry.name] = citationLinesFromReferenceText(working[entry.name]).flatMap(line => {
        const book = registry.byLine.get(line);
        return book ? [{ bookId: book.id, renderedCitation: line }] : [];
      });
    }
    const outcome = await planWeeklyCitations(
      working[loop.name],
      columns,
      {
        requirements,
        citationScope: "week",
        ...(requestedConcepts.length ? { requestedConcepts } : {}),
        ...(effectiveScopedRows
          // Named weeks (or the §102 derived empty-row scope) bind the planner
          // to those rows only (live B4: unscoped planning swapped citations in
          // weeks outside the request).
          ? { writableRowIndices: new Set(effectiveScopedRows) }
          : preserveExistingCitations.includes(loop.name) ? { writableRowIndices: new Set(working[loop.name].flatMap((row, index) => {
          const previous = row._rowId ? currentContents?.[loop.name]?.find(previous => previous._rowId === row._rowId) ?? currentContents?.[loop.name]?.[index] : currentContents?.[loop.name]?.[index];
          return String(previous?.[columns.referencesField] ?? "").replace(/<[^>]*>/g, "").trim() ? [] : [index];
        })) } : {}),
        referenceText: sourceMembership === "weekly" ? sourceRegistryText : bibliographyText(),
        renderedReferenceText: bibliographyText(),
        sourceMembership,
        writableBibliographyLines: writableReferenceEntries
          .flatMap(entry => citationLinesFromReferenceText(working[entry.name]).filter(line =>
            (entry.resourceContent !== "mixed" || registry.byLine.has(line)) &&
            (!preserveExistingCitations.includes(entry.name) || !citationLinesFromReferenceText(currentContents?.[entry.name]).includes(line)))),
        allowBibliographyAdditions: sourceMembership === "weekly" || Boolean(referenceKey),
        rebuildBibliography: sourceMembership !== "weekly" && !writableReferenceEntries.some(entry => entry.resourceContent === "mixed") && !preserveExistingCitations.includes(loop.name) && !writableReferenceEntries.some(entry => preserveExistingCitations.includes(entry.name)) &&
          !instruction?.trim() && referenceEntries.every(entry =>
          citationLinesFromReferenceText(currentContents?.[entry.name]).length === 0),
        citationPolicy: policy,
        yearFloor: effectiveYearFloor,
        ...(request.countMode === "add" && request.requestedCount ? { referenceLimit: Math.min(REFERENCE_TOTAL_ENTRIES, initialBibliographyCount + request.requestedCount) } : {}),
        bibliographyBooks: registry.books,
        bibliographyByLine: registry.byLine,
        decisionCache,
        signal,
        assessmentRun,
        catalogEvidence,
        ...(catalogAssisted ? { catalogAssisted: true, proposedBindings: proposedBindingsByPlan.get(loop.name) ?? new Map(), declaredBindings: declaredBindingsByPlan.get(loop.name) ?? new Set(), annotationTransport } : {}),
        ...(priorityBookIds.length ? { priorityBookIds } : {}),
        ...(exclusiveBooks ? { exclusiveBooks: true, exclusiveSelectedBooks: selectedBooks } : {}),
        // §77 B / §114: only a named/scoped week add (or the derived empty-row
        // scope from §103/§108) on the non-catalog-assisted path opts into the
        // shared week-gap -> sweep -> §113 chain; full passes keep their flow.
        noSelectionWeekAdd: !catalogAssisted && !exclusiveBooks && priorityBookIds.length === 0 &&
          Boolean(effectiveScopedRows?.length),
        // §114 — the fill-missing facet carries scope only. It scales the shared
        // chain to every in-scope week; section-regeneration runs stay on their
        // proven replacement path (no fill facet, no unified flag).
        unifiedRescue: fillMissingSegment === true,
        protectedCitationIds: planLoops.flatMap(entry => working[entry.name].flatMap(row => row.referenceMapping?.sources.map(source => source.citationId) ?? [])),
        courseSubject,
        callModel,
        onEvent,
      },
    );
    if (!outcome) {
      completed.push({ loop: loop.name, requirements, mappings: [], summary: null });
      continue;
    }
    // §66/§113 diagnostics travel as a working row key into proposal group
    // metadata (never into saved content: stripRowReferenceMetadata removes
    // it). Only an enabled fallback path sets a key, so kill-switch/no-gap
    // output stays byte-identical.
    const hasWeekGap = Boolean(outcome.summary?.weekGapDiscovery);
    const hasRelaxed = Boolean(outcome.summary?.relaxedSecondPass);
    const hasAssume = Boolean(outcome.summary?.assumeContext);
    const citationDiagnostics = hasWeekGap || hasRelaxed || hasAssume ? {
      ...(hasWeekGap ? { weekGapDiscovery: outcome.summary.weekGapDiscovery } : {}),
      ...(hasRelaxed ? { relaxedSecondPass: outcome.summary.relaxedSecondPass } : {}),
      // §115 — durable, honest audit of every env-gated term-claim acceptance.
      // Row mappings stay zod-strict (shared/ untouched); the markings ride on
      // the existing proposal-diagnostics channel, not on the saved cell.
      ...(hasAssume ? { assumeContext: outcome.summary.assumeContext } : {}),
      searchStats: outcome.summary.searchStats,
    } : null;
    if (citationDiagnostics) for (const row of working[loop.name]) row.citationDiagnostics = citationDiagnostics;
    if (sourceMembership === "weekly") sourceRegistryText = outcome.sourceRegistryText;
    for (const mapping of outcome.mappings) {
      // A restyle re-assesses the cell's prior sources; an evidence downgrade
      // must never delete already-accepted content. Restore any prior source
      // the planner dropped, from the pre-edit cell lines, rendered in the
      // model's restyled line (BUG-1). New additions are unaffected: they are
      // not prior identities and still require a passing verdict.
      const previousRow = currentContents?.[loop.name]?.[mapping.rowIndex];
      const restored = retainDowngradedPriorSources({ mapping, previousRow,
        renderedCell: generatedCellsByRow.get(mapping.rowIndex), columns, registry, registryBooks: registry.books });
      if (restored) {
        working[loop.name][mapping.rowIndex][columns.referencesField] = restored.renderedCell;
        mapping.sources = restored.sources;
        mapping.evidence = restored.evidence;
        mapping.assignments = restored.assignments;
        mapping.renderedCitations = restored.renderedCitations;
        mapping.renderedCell = restored.renderedCell;
        mapping.citationCellHash = restored.citationCellHash;
        mapping.gaps = restored.gaps;
        mapping.status = restored.status;
      } else {
        // Fresh rows restore nothing, but the invariant is unconditional: the
        // binding's renderedCell and hash describe the cell the proposal
        // actually ships (the model's text in `working`), never the planner's
        // rendered subset alone — otherwise accept hash-guards a cell the
        // binding never claimed.
        const shippedCell = String(working[loop.name][mapping.rowIndex]?.[columns.referencesField] ?? "");
        mapping.renderedCell = shippedCell;
        mapping.citationCellHash = citationCellHash(shippedCell);
      }
      working[loop.name][mapping.rowIndex].referenceMapping = mapping;
      // §79 — a round that finds no support for an ALREADY-CITED week must not
      // erase its saved citation from the in-memory candidate. The proposal
      // merge re-applies the same guard; doing it here keeps the candidate, its
      // cached cell hash and every downstream consumer honest. An explicit
      // removal instruction is the only thing that may clear the cell.
      if (mapping?.status === "unavailable" && Array.isArray(mapping.renderedCitations) &&
        mapping.renderedCitations.length === 0 &&
        !/\b(remove|delete|clear|blank|empty|strip|erase|wipe|omit|drop)\b/i.test(String(instruction ?? ""))) {
        const savedCell = previousRow?.[columns.referencesField];
        const savedLines = require("../references/citation-matching").citationLinesFromReferenceText(savedCell);
        if (typeof savedCell === "string" && savedLines.length) {
          working[loop.name][mapping.rowIndex][columns.referencesField] = savedCell;
          console.warn(`[ai/generation] §79 retained a saved citation for an unavailable week (${loop.name} row ${mapping.rowIndex}).`);
        }
      }
      for (const [index, source] of mapping.sources.entries()) {
        const line = mapping.renderedCitations[index];
        if (source.kind === "web") continue;
        if (sourceMembership === "weekly") weeklyEvidence.push({ bookId: source.bookId, renderedCitation: line });
        const key = writableReferenceEntries.find(entry => citationLinesFromReferenceText(working[entry.name]).includes(line))?.name ??
          (sourceMembership === "bibliography" ? referenceKey : null);
        if (key) (referenceEvidenceByKey[key] ??= []).push({ bookId: source.bookId, renderedCitation: line });
      }
    }
    const before = bibliographyText();
    if (sourceMembership === "bibliography" && referenceKey && outcome.referenceText !== before) {
      const { updateBibliographyText } = require("../references/citation-matching");
      const additions = outcome.additions ?? outcome.referenceText.slice(before.trimEnd().length).trim().split("\n").filter(Boolean);
      for (const entry of writableReferenceEntries) {
        working[entry.name] = updateBibliographyText(working[entry.name], { remove: outcome.removals ?? [], add: entry.name === referenceKey ? additions : [] });
      }
    }
    if (sourceMembership === "bibliography" && writableReferenceEntries.some(entry => entry.resourceContent === "mixed")) {
      const lines = citationLinesFromReferenceText(bibliographyText());
      if (outcome.mappings.some(mapping => mapping.renderedCitations.some(citation => !lines.includes(citation)))) {
        throw new AppError("The selected weekly citations could not be rendered in the bibliography. Review the reference layout and regenerate the linked sections. Your saved content has not changed.", 422);
      }
    }
    planned.push({ loop: loop.name, summary: outcome.summary });
    completed.push({ loop: loop.name, requirements, mappings: outcome.mappings.map(mapping => validateRowMapping(mapping).mapping),
      selectedBooks: outcome.selectedBooks ?? [], referenceBooks: citationLinesFromReferenceText(bibliographyText())
        .map(line => registry.byLine.get(line)).filter(Boolean), summary: outcome.summary });
  }
  signal?.throwIfAborted();
  // Last write before the plan is handed to the proposal builders: a CARE-week
  // "N/A" rendered by the model must never reach a references cell. Do this on
  // `working` so the cached cell hashes below describe what is actually stored.
  dropPlaceholderReferenceCells(working, planLoops, currentContents);
  for (const { loop, ...completedPlan } of completed) {
    const { referencesField } = learningPlanColumnRoles(entries.find(entry => entry.name === loop));
    citationPlans.set(loop, {
      ...structuredClone(completedPlan), rowCount: working[loop].length, request, instruction, contextHash, policyHash: fingerprint(policy),
      sourceMembership, bibliographyHash: fingerprint(sourceMembership === "weekly" ? null : bibliographyText()),
      citationCellsHash: fingerprint(working[loop].map(row => citationCellHash(row[referencesField]))),
    });
  }
  Object.assign(result, working);
  return planned.length ? planned : null;
}

/**
 * Lift row-level citation bindings into proposal group metadata the apply
 * service materializes, and derive the legacy review shape from the mapping
 * (single meaning of topic coverage). Mirrors persistFreshGenerationProposal
 * for groups built outside it.
 */
function liftReferenceMetadata(value) {
  if (!Array.isArray(value)) return {};
  const referenceMapping = value.flatMap((row, rowIndex) => row?.referenceMapping ? [{ rowIndex, ...row.referenceMapping }] : []);
  if (!referenceMapping.length) return {};
  const { reviewFromMapping } = require("../references/topic-citation-bindings");
  return {
    referenceMapping,
    referenceReview: referenceMapping.map(({ rowIndex, ...mapping }) => reviewFromMapping({ ...mapping, rowIndex })),
    ...(value.find(row => row?.citationDiagnostics)?.citationDiagnostics ?? {}),
  };
}

// Row-embedded working keys are pipeline state, not content: strip them from
// proposed changes so they never land inside saved contents (the durable,
// server-owned form is `_referenceMapping`, materialized at apply).
function stripRowReferenceMetadata(value) {
  if (!Array.isArray(value)) return value;
  return value.map((row) => {
    if (!row || typeof row !== "object") return row;
    if (!("referenceMapping" in row) && !("referenceReview" in row) && !("referenceEvidence" in row) && !("citationDiagnostics" in row)) return row;
    const content = { ...row };
    delete content.referenceMapping;
    delete content.referenceReview;
    delete content.referenceEvidence;
    delete content.citationDiagnostics;
    return content;
  });
}

/**
 * Build the proposed cell on a partial match (Mechanism A extension). Retained
 * lines — resolved or not — are kept verbatim in their original positions; a
 * NEW line survives only when its catalog record was selected by the planner.
 * The original line order is preserved, so authored content is never dropped.
 */
function composeCellWithRetained(catalogCitations, keptIndices, selectedBooks, supportedBookIds) {
  return catalogCitations
    .filter((line, index) => keptIndices.has(index) || Boolean(selectedBooks[index] && supportedBookIds.has(selectedBooks[index].id)))
    .join("\n");
}

/**
 * §150 — the canonical exclusive guard for STRING reference sections. Shared by
 * the operations finalizer and the fresh-generation output boundary so both
 * enforce the same contract: every NEW line must resolve to an instructor-
 * selected record; prior and identity-preserving restyled lines are retained.
 * No identity logic of its own — formatting, registry resolution and refusal
 * copy all come from the helpers the two paths already use.
 */
async function assertExclusiveReferenceSections({ structure, candidate, currentContents, permittedBooks = [], citationRequest = null, onEvent = null }) {
  const { bookMeetsCitationPolicy } = require("../references/citation-policy");
  const { matchesFormattedCitation, parseCatalogEntries, citationLinesFromReferenceText, isBibliographicLine } = require("../references/citation-matching");
  const { formatCatalogBooks } = require("../references/catalog-format");
  const { AppError } = require("../../../shared/utils/AppError");
  const permitted = (permittedBooks ?? []).filter(book => book?.id && bookMeetsCitationPolicy(book, citationRequest ?? null));
  const selectedEntries = permitted.length ? parseCatalogEntries([formatCatalogBooks(permitted)]) : [];
  const entries = [...(structure?.variables ?? []), ...(structure?.loops ?? [])];
  for (const entry of entries) {
    const isReferenceSection = entry.resourceContent !== "tools" &&
      (entry.semantic?.role === "references" || ["references", "mixed"].includes(entry.resourceContent));
    if (!isReferenceSection || typeof candidate?.[entry.name] !== "string") continue;
    const previousLines = new Set(citationLinesFromReferenceText(currentContents?.[entry.name]));
    const candidateLines = citationLinesFromReferenceText(candidate[entry.name]);
    // Group headings ("Books", "Professional Organizations and Standards") are
    // <p><strong>…</strong></p> lines to citationLinesFromReferenceText; they
    // name no record and must not be judged as an unselected identity.
    const additions = candidateLines.filter(line => !previousLines.has(line) && isBibliographicLine(line));
    if (!additions.length) continue;
    // An identity-preserving restyle rewrites a prior source's presentation, so
    // the restyled line differs by string without being a new catalog identity.
    // Resolve both sides once through the canonical registry and keep every
    // line the section already cited, mirroring the weekly-cell guard.
    let isPriorLine = () => false;
    let resolution = null;
    if (previousLines.size) {
      const { resolveCitationRegistry } = require("../references/citation-registry");
      resolution = await resolveCitationRegistry([...new Set([...candidateLines, ...previousLines])].join("\n"), [], undefined, []);
      const priorIds = new Set([...previousLines].map(line => resolution.byLine.get(line)?.id).filter(Boolean));
      isPriorLine = line => {
        const book = resolution.byLine.get(line);
        return Boolean(book && priorIds.has(book.id));
      };
    }
    const refusedLine = additions.find(line => !selectedEntries.some(record => matchesFormattedCitation(line, record)) && !isPriorLine(line));
    if (!refusedLine) continue;
    // Name the refused line and, when the server can resolve it, the catalog
    // record it belongs to; the permitted set is the selected records that
    // passed the citation policy.
    const resolved = resolution?.byLine?.get(refusedLine);
    const reason = resolved
      ? `it resolves to ${selectedTitleFor(resolved)}, which is not in the instructor-selected books`
      : "its identity could not be resolved to an instructor-selected catalog record";
    const permittedTitles = formatPermittedTitles(permitted.map(book => book.title));
    const permittedText = permittedTitles
      ? `The instructor-selected books are ${permittedTitles}. `
      : "No instructor-selected books are eligible for the requested source types. ";
    const error = new AppError(`The new reference ${quoteRefusalLine(refusedLine)} in "${entry.name}" was refused because ${reason}. ` +
      `${permittedText}No content was changed.`, 422);
    error.reasonCode = "EXCLUSIVE_BOOKS_NEW_REFERENCE";
    error.data = { section: entry.name, citation: refusedLine, bookId: resolved?.id ?? null };
    try { onEvent?.("guard_rejected", error.message); } catch (_) {}
    throw error;
  }
}

// Scoped operations may assess only the citation cells they actually change.
// Do not replace requested sources or widen an operation into a section edit.
async function finalizeScopedCitationGroups(groups, currentContents, structure, options = {}) {
  options.signal?.throwIfAborted();
  const assessmentRun = options.assessmentRun ?? require("../references/citation-assessment-run").createCitationAssessmentRun({ signal: options.signal });
  const decisionCache = assessmentRun.decisionCache;
  const { applyGroupToContents } = require("./delta-merger");
  const { learningPlanColumnRoles, allowsIndependentWeeklySources } = require("../../templates");
  const { planWeeklyCitations } = require("../references/topic-citation-planner");
  const { citationLinesFromReferenceText } = require("../references/citation-matching");
  const { citationCellHash, validateRowMapping, reviewFromMapping, fingerprint, isUnitGap, rowStatusFromCoverage } = require("../references/topic-citation-bindings");
  const { AppError } = require("../../../shared/utils/AppError");
  const overrideTargetIds = new Set(Array.isArray(options.overrideTarget?.bookIds) ? options.overrideTarget.bookIds : []);
  const overrideRequestIds = new Set(Array.isArray(options.overrideEvidenceForBookIds) ? options.overrideEvidenceForBookIds : []);
  let candidate = structuredClone(currentContents ?? {});
  for (const group of groups) candidate = applyGroupToContents({ contents: candidate, group, structure }).updatedContents;
  const entries = [...(structure?.variables ?? []), ...(structure?.loops ?? [])];
  const independentWeeklySources = allowsIndependentWeeklySources(structure);
  // v6 — same authoritative concepts as the section planner. Derived here when
  // the caller did not already supply them; absent/empty keeps v5 behavior.
  const requestedConcepts = Array.isArray(options.requestedConcepts)
    ? options.requestedConcepts : extractRequestedConcepts(options.instruction);
  const referenceText = entries.filter(entry => entry.resourceContent !== "tools" &&
    (entry.semantic?.role === "references" || ["references", "mixed"].includes(entry.resourceContent)))
    .flatMap(entry => typeof candidate[entry.name] === "string" ? citationLinesFromReferenceText(candidate[entry.name]) : []).join("\n");
  // Exclusive mode also governs free-text reference sections (bibliographies and
  // resources), not only weekly citation cells. An authorized operation's
  // replace_text can introduce a whole list, so the final boundary checks every
  // NEW line in a reference section against the selected records. Lines already
  // present before the edit are retained regardless (exclusivity never deletes
  // authored content), matching the reference-only postprocessor guard.
  if (options.exclusiveBooks) {
    await assertExclusiveReferenceSections({ structure, candidate, currentContents,
      permittedBooks: options.priorityBooks, citationRequest: options.citationRequest, onEvent: options.onEvent });
  }
  const courseSubject = options.course ? { title: options.course.title, code: options.course.courseCode, description: options.course.description } : null;
  const descriptionEntry = entries.find(entry => entry.binding === "course_description" || entry.semantic?.role === "course_description");
  if (courseSubject && descriptionEntry) courseSubject.description = candidate[descriptionEntry.name] ?? courseSubject.description;
  const { citationPolicy, resolveCitationRequest } = require("../references/citation-policy");
  const { resolveCitationRegistry } = require("../references/citation-registry");
  const { resolveVerifiedWebSource, normalizeWebCitationIdentity } = require("../references/web-reference-tools");
  const referenceEvidence = groups.flatMap(group => group.metadata?.referenceEvidence ?? []);
  // Web-only planner semantics. Absent/empty keeps the v5/v6 book contract
  // byte-identical; these hints are never derived from a global concept regex.
  const webPlanThemes = [...new Set(groups.flatMap(group =>
    Array.isArray(group.metadata?.webThemes) ? group.metadata.webThemes : []))].slice(0, 10);
  const webPlanIntent = groups.find(group => group.metadata?.webCitationIntent)?.metadata.webCitationIntent ?? "none";
  for (const entry of (structure.loops ?? []).filter(entry => entry.semantic?.role === "learning_plan")) {
    const { referencesField } = learningPlanColumnRoles(entry);
    for (const row of currentContents[entry.name] ?? []) {
      const checked = validateRowMapping(row._referenceMapping);
      if (!checked.ok || citationCellHash(row[referencesField]) !== checked.mapping.citationCellHash) continue;
      referenceEvidence.push(...checked.mapping.sources.flatMap((source, index) => source.kind === "web"
        ? [{ ...source.record, renderedCitation: checked.mapping.renderedCitations[index] }]
        : independentWeeklySources ? [{ bookId: source.bookId, renderedCitation: checked.mapping.renderedCitations[index] }] : []));
    }
  }
  const weeklyReferenceText = independentWeeklySources ? (structure.loops ?? []).filter(entry => entry.semantic?.role === "learning_plan")
    .flatMap(entry => {
      const { referencesField } = learningPlanColumnRoles(entry);
      return (candidate[entry.name] ?? []).flatMap(row => citationLinesFromReferenceText(row[referencesField]));
    }).join("\n") : "";
  const requirementsByPlan = new Map();
  // Partial-fulfillment questions raised by any weekly row, merged into one
  // proposal-level question below (handoff §29).
  const partialQuestions = [];
  let registry;
  for (const group of groups) {
    // §81 — capture the bounded path's question BEFORE this finalizer rewrites
    // it. It names selected books the model omitted entirely; the gate below
    // only sees the emitted subset and must not drop them from the card.
    const engineClarification = group.metadata?.clarification?.kind === "unsupported_selection" &&
      group.metadata.clarification.reason === "requested_addition_count_unmet"
      ? group.metadata.clarification : null;
    const entry = entries.find(entry => entry.name === group.targetSection);
    if (entry?.semantic?.role !== "learning_plan") continue;
    const columns = learningPlanColumnRoles(entry);
    if (!columns.referencesField || !columns.topicField || !Array.isArray(candidate[entry.name])) continue;
    // §151 — the answered week's row is re-gated even when the planner cached
    // its mapping: it is the row the instructor explicitly overrode.
    const overrideScopedRows = options.overrideWeek
      ? scopedRowsFromOverrideWeek({ week: options.overrideWeek, rows: candidate[entry.name] ?? [], weekField: columns.weekField })
      : [];
    // Formatting-only groups never cite, so there is nothing to plan. An EMPTY
    // operation list is not formatting-only: `every` on [] is vacuously true,
    // and a group whose operations were already removed would skip the partial
    // path (and its instruction rewrite) entirely. An empty list is a normal
    // live shape after a prior finalization, so it must reach the planner.
    if (group.authorization?.mode === "document_operations" && group.authorization.operations.length > 0 &&
      group.authorization.operations.every(operation => ["format_text", "set_list"].includes(operation.kind))) continue;
    const mappings = [];
    let request = group.metadata?.citationRequest ?? options.citationRequest;
    for (const [rowIndex, row] of candidate[entry.name].entries()) {
      options.signal?.throwIfAborted();
      let cell = String(row[columns.referencesField] ?? "");
      const previousRows = currentContents?.[entry.name] ?? [];
      const previous = row._rowId ? previousRows.find(previous => previous._rowId === row._rowId) ?? (!previousRows[rowIndex]?._rowId ? previousRows[rowIndex] : undefined) : previousRows[rowIndex];
      if (String(row[columns.referencesField] ?? "") === String(previous?.[columns.referencesField] ?? "") && row[columns.topicField] !== previous?.[columns.topicField]) {
        const message = "The topic changed. Existing citations were preserved without a coverage claim. Request a linked citation update to reassess this row.";
        group.metadata = { ...group.metadata, linkedCitationUpdates: [...(group.metadata?.linkedCitationUpdates ?? []),
          { rowIndex, field: columns.referencesField, reason: "topic_changed", message }],
          referenceReview: [...(group.metadata?.referenceReview ?? []), { rowIndex, status: "needs_review", evidenceStatus: "unavailable", message }] };
        try { options.onEvent?.("grounding_gap", `Row ${rowIndex + 1}: topic changed; request a linked citation update. Existing citations were not rewritten.`); } catch (_) {}
      }
      if (!cell.trim() || cell === String(previous?.[columns.referencesField] ?? "")) continue;
      request ??= await resolveCitationRequest(options.instruction, options.callModel);
      const policy = citationPolicy(request, []);
      if (!requirementsByPlan.has(entry.name)) {
        const rows = structuredClone(candidate[entry.name]);
        const requirements = require("../references/plan-topics").buildTopicRequirements(rows, columns);
        requirementsByPlan.set(entry.name, { rows, requirements, mappings: new Map() });
      }
      const plan = requirementsByPlan.get(entry.name);
      const assignmentKey = fingerprint([rowIndex, policy]);
      if (plan.mappings.has(assignmentKey) && !overrideScopedRows.includes(rowIndex)) {
        const mapping = plan.mappings.get(assignmentKey);
        if (mapping) mappings.push(mapping);
        continue;
      }
      let citations = citationLinesFromReferenceText(cell);
      if (overrideScopedRows.includes(rowIndex) && overrideTargetIds.size) {
        const { composeCatalogCitation } = require("../references/catalog-format");
        for (const book of options.priorityBooks ?? []) {
          if (!overrideTargetIds.has(book.id) || !overrideRequestIds.has(book.id)) continue;
          const line = composeCatalogCitation(book);
          if (line && !citations.some(citation => citation === line ||
            citationLinesFromReferenceText(citation).includes(line))) citations.push(line);
        }
      }
      const previousBinding = validateRowMapping(previous?._referenceMapping);
      const previousSources = previousBinding.ok && previousBinding.mapping.rowId === (previous._rowId ?? `legacy-row:${rowIndex}`) &&
        previousBinding.mapping.topicField === columns.topicField && citationCellHash(previous[columns.referencesField]) === previousBinding.mapping.citationCellHash
        ? previousBinding.mapping.sources.flatMap((source, index) => source.kind === "web"
          ? [{ ...source.record, renderedCitation: previousBinding.mapping.renderedCitations[index] }] : []) : [];
      let selectedWebSources = citations.flatMap(citation => {
        // Retained evidence is reusable, not its old support judgment. Do not
        // borrow another row's web authorization or silently refresh a snapshot.
        // §106 — compare web identity through a web-only normalizer that drops
        // inline marks/entities. A model/editor rendering `<em>Title</em>` is
        // the SAME verified page as the stored plain line. The emitted line is
        // still stored verbatim as `renderedCitation`, so the accepted cell
        // keeps every byte of the model's text. Catalog lines never use this.
        const record = resolveVerifiedWebSource(citation, [...(group.metadata?.referenceEvidence ?? []), ...previousSources]);
        return record ? [{ record: { kind: record.kind, refId: record.refId, title: record.title, url: record.url,
          retrievedAt: record.retrievedAt, content: record.content, contentHash: record.contentHash }, renderedCitation: citation }] : [];
      });
      // Theme-based required units apply ONLY to a row with verified web
      // sources and an explicit add/find-online intent.
      const webConceptUnits = selectedWebSources.length > 0 && webPlanThemes.length > 0 &&
        ["add_online_reference", "find_online"].includes(webPlanIntent);
      const catalogReferenceText = citationLinesFromReferenceText([referenceText, weeklyReferenceText].filter(Boolean).join("\n"))
        .filter(citation => !resolveVerifiedWebSource(citation, [...referenceEvidence, ...previousSources])).join("\n");
      registry ??= await resolveCitationRegistry(catalogReferenceText, [], undefined, referenceEvidence);
      let catalogCitations = citations.filter(citation => !selectedWebSources.some(source =>
        normalizeWebCitationIdentity(source.renderedCitation) === normalizeWebCitationIdentity(citation)));
      const selectedRegistry = await resolveCitationRegistry(catalogCitations.join("\n"), registry.books, undefined, referenceEvidence);
      let selectedBooks = catalogCitations.map(citation => selectedRegistry.byLine.get(citation));
      // The pre-edit cell's lines, resolved once and lazily: the exclusivity
      // check reads their identities, and a rewrite that restyles a kept line
      // can emit it in a form the candidate registry misses.
      const priorLines = citationLinesFromReferenceText(previous?.[columns.referencesField] ?? "");
      let splitPriorFragments = [];
      let priorRegistryPromise = null;
      const resolvePriorRegistry = async () => {
        priorRegistryPromise ??= priorLines.length
          ? resolveCitationRegistry(priorLines.join("\n"), registry.books, undefined, referenceEvidence)
          : Promise.resolve({ lines: [], byLine: new Map(), books: [] });
        return priorRegistryPromise;
      };
      if (selectedBooks.some(book => !book) && priorLines.length) {
        const { matchesFormattedCitation } = require("../references/citation-matching");
        const { composeCatalogCitation } = require("../references/catalog-format");
        const priorRegistry = await resolvePriorRegistry();
        const priorRecords = priorRegistry.books;
        // A kept line inherits the record the cell already cited: verbatim
        // lines resolve directly from the prior registry; a restyled line
        // matches its prior record with the same composition the registry's
        // own matcher uses — URLs included, or the link check rejects every
        // URL-bearing citation (the live P4r verbatim failure).
        selectedBooks = catalogCitations.map(citation => selectedRegistry.byLine.get(citation) ??
          priorRegistry.byLine.get(citation) ??
          priorRecords.find(book => matchesFormattedCitation(citation, {
            title: book.title, year: book.publishYear,
            citation: [composeCatalogCitation(book), ...(Array.isArray(book.sourceUrls) ? book.sourceUrls : [])].join(" "),
          })) ?? null);
      }
      // A weekly cell can carry the same record twice: the model re-emits a
      // kept line (verbatim or restyled) alongside its new citation and the
      // merge keeps both (live P1r: Tomsho x2 + Jena). Bind each source once —
      // drop the later repeats — so the mapping renders the cell normalized.
      // Bibliography lists keep strict whole-list uniqueness.
      if (independentWeeklySources && catalogCitations.length > 1) {
        const seenIds = new Set();
        const keepCatalogIndex = [];
        catalogCitations.forEach((citation, index) => {
          const book = selectedBooks[index];
          if (book && seenIds.has(book.id)) return;
          if (book) seenIds.add(book.id);
          keepCatalogIndex.push(index);
        });
        if (keepCatalogIndex.length !== catalogCitations.length) {
          const keptCatalogSet = new Set(keepCatalogIndex);
          const rebuiltCitations = [];
          const rebuiltWeb = [];
          let catalogCursor = 0;
          for (const citation of citations) {
            const webRecord = selectedWebSources.find(source => source.renderedCitation === citation);
            if (webRecord) { rebuiltWeb.push(webRecord); rebuiltCitations.push(citation); continue; }
            // Consume one catalog position per occurrence: matching by the
            // citation string alone would remove every copy of a repeated line,
            // including the first one the cell already held.
            if (keptCatalogSet.has(catalogCursor)) rebuiltCitations.push(citation);
            catalogCursor += 1;
          }
          citations = rebuiltCitations;
          selectedWebSources = rebuiltWeb;
          catalogCitations = keepCatalogIndex.map(index => catalogCitations[index]);
          selectedBooks = keepCatalogIndex.map(index => selectedBooks[index]);
          if (typeof plan.rows[rowIndex]?.[columns.referencesField] === "string") {
            plan.rows[rowIndex][columns.referencesField] = joinReferenceLines(catalogCitations);
          }
        }
      }
      // The model can also fuse two citations into ONE paragraph with no
      // separator (live P4r: "...26252.Dick Caro. 2026. ..."): the cell
      // extractor yields a single line matching no record. An unresolved
      // emitted line is accepted as split only when EVERY fragment resolves
      // to exactly one verified record — fused text never gains an identity.
      if (selectedBooks.some(book => !book) && catalogCitations.length) {
        const { matchesFormattedCitation: matchesCitation } = require("../references/citation-matching");
        const { composeCatalogCitation: composeCitation } = require("../references/catalog-format");
        const resolveRecord = async line => {
          const { resolveCatalogCandidates } = require("../../book-lookup");
          let candidates;
          try { candidates = await resolveCatalogCandidates({ citationTexts: [line] }); } catch (_) { candidates = []; }
          const matches = candidates.filter(candidate => composeCitation(candidate) === line ||
            matchesCitation(line, { title: candidate.title, year: candidate.publishYear, citation: [composeCitation(candidate), ...(Array.isArray(candidate.sourceUrls) ? candidate.sourceUrls : [])].join(" ") }));
          return matches.length === 1 ? matches[0] : null;
        };
        const splitResolve = async (line, depth) => {
          const record = await resolveRecord(line);
          if (record) return [record];
          if (depth >= 3 || line.length <= 60) return null;
          const boundaries = [];
          for (let index = 1; index < line.length - 1; index++) {
            if (line[index] === "." && (line[index + 1] === " " || /[A-Z]/.test(line[index + 1] ?? ""))) boundaries.push(index + 1);
          }
          if (boundaries.length > 40) boundaries.length = 40;
          for (const boundary of boundaries) {
            const left = line.slice(0, boundary).trim();
            const right = line.slice(boundary).trim();
            if (left.length < 25 || right.length < 25) continue;
            const leftFragments = await splitResolve(left, depth + 1);
            if (!leftFragments) continue;
            const rightFragments = await splitResolve(right, depth + 1);
            if (!rightFragments) continue;
            return [...leftFragments, ...rightFragments];
          }
          return null;
        };
        const splitByLine = new Map();
        for (const [index, citation] of catalogCitations.entries()) {
          // A line already in the pre-edit cell is retained content: it must be
          // re-appended verbatim, never fused/split into canonical records.
          if (selectedBooks[index] || priorLines.includes(citation)) continue;
          const fragments = await splitResolve(String(citation), 0);
          if (fragments) splitByLine.set(index, fragments);
        }
        if (splitByLine.size) {
          const splitCatalogSet = new Set(splitByLine.keys());
          const rebuiltCitations = [];
          const rebuiltWeb = [];
          const rebuiltIsWeb = [];
          const rebuiltBooks = [];
          const rebuiltIsPrior = [];
          let catalogCursor = 0;
          for (const citation of citations) {
            const webRecord = selectedWebSources.find(source => source.renderedCitation === citation);
            if (webRecord) {
              rebuiltWeb.push(webRecord); rebuiltCitations.push(citation); rebuiltIsWeb.push(true); rebuiltBooks.push(null); rebuiltIsPrior.push(true);
              continue;
            }
            const fragments = splitCatalogSet.has(catalogCursor) ? splitByLine.get(catalogCursor) : null;
            catalogCursor += 1;
            if (!fragments) {
              rebuiltCitations.push(citation); rebuiltIsWeb.push(false);
              rebuiltBooks.push(selectedBooks[catalogCursor - 1] ?? null); rebuiltIsPrior.push(false);
              continue;
            }
            for (const book of fragments) {
              rebuiltCitations.push(composeCitation(book)); rebuiltIsWeb.push(false); rebuiltBooks.push(book); rebuiltIsPrior.push(priorLines.includes(composeCitation(book)));
            }
          }
          citations = rebuiltCitations;
          selectedWebSources = rebuiltWeb;
          catalogCitations = rebuiltCitations.filter((_, index) => !rebuiltIsWeb[index]);
          selectedBooks = rebuiltBooks.filter((_, index) => !rebuiltIsWeb[index]);
          // A split turns a prior line into verified fragments; only a fragment
          // that was literally present before the edit counts as prior content.
          splitPriorFragments = rebuiltIsPrior.filter((_, index) => !rebuiltIsWeb[index]);
          cell = joinReferenceLines(catalogCitations);
          plan.rows[rowIndex][columns.referencesField] = cell;
          if (group.authorization?.mode === "cells" && Object.hasOwn(group.changes ?? {}, rowIndex)) {
            group.changes[rowIndex][columns.referencesField] = cell;
          }
          options.onEvent?.("repaired", `Separated a fused citation line into ${catalogCitations.length} verified catalog records.`);
        }
      }
      // Mechanism B (verified-citation passthrough) runs AFTER every kept-line /
      // split repair and BEFORE both gates, so the exclusivity and exactness
      // gates assess the substituted canonical text. The exclusivity gate
      // reuses the same policy-eligible selected-book set. Mechanism A's
      // prior-line identities are resolved once and shared by both gates.
      const { bookMeetsCitationPolicy } = require("../references/citation-policy");
      const { bindCitationToSelected } = require("../references/citation-matching");
      const eligibleSelectedBooks = (options.priorityBooks ?? []).filter(book => bookMeetsCitationPolicy(book, request));
      const permitted = new Set(eligibleSelectedBooks.map(book => book.id));
      const priorCitations = new Set(priorLines);
      // Identity-preserving restyles rewrite an existing source's presentation,
      // so the new line differs by string but is not a new catalog identity.
      // Resolve the prior lines to their records before deciding "new"
      // (shared lazy resolution with the exactness check below).
      const priorRegistry = await resolvePriorRegistry();
      const priorBooks = new Set(priorRegistry.books.map(book => book.id));
      // "Keep verbatim, verify only the new" (extension of Mechanism A):
      // partition this cell's catalog lines into RETAINED — already present in
      // the pre-edit cell (literally, as a verified split fragment, or as a
      // restyle resolving to a record a prior line resolved to) — and NEW.
      // A retained line is never identity/exactness-verified or bound, whether
      // or not it resolves to a catalog record; it is re-appended verbatim in
      // its original position. Only new lines face the full identity ->
      // exclusivity -> evidence gate chain. Compute the partition BEFORE
      // Mechanism B so the binder can never silently canonicalize a retained
      // line; a retained line with no record is withheld from the planner below.
      // A prior row mapping that exists but is invalid for this row (wrong row
      // id, tampered snapshot, stale cell hash) means its web-source lines were
      // never verified here. Such URL-bearing lines must stay in the full gate
      // chain rather than be kept as "retained" prose.
      const invalidPriorWebBinding = Boolean(previous?._referenceMapping) && !(
        previousBinding.ok && previousBinding.mapping.rowId === (previous._rowId ?? `legacy-row:${rowIndex}`) &&
        previousBinding.mapping.topicField === columns.topicField &&
        citationCellHash(previous[columns.referencesField]) === previousBinding.mapping.citationCellHash);
      const keptIndices = new Set(catalogCitations.flatMap((citation, index) => {
        const retained = priorCitations.has(citation) || Boolean(splitPriorFragments[index]) ||
          Boolean(selectedBooks[index] && priorBooks.has(selectedBooks[index].id));
        if (!retained) return [];
        if (invalidPriorWebBinding && !selectedBooks[index] &&
          /https?:\/\//i.test(String(citation)) &&
          !selectedWebSources.some(source => source.renderedCitation === citation)) return [];
        return [index];
      }));
      const newIndices = catalogCitations.map((_, index) => index).filter(index => !keptIndices.has(index));
      const boundCitations = bindCitationToSelected({ catalogCitations, selectedBooks, citations,
        priorityBooks: eligibleSelectedBooks, request, onEvent: options.onEvent,
        onlyIndices: new Set(newIndices),
        describeRow: () => describeRefusalRow(columns.weekField, rowIndex, row) });
      if (boundCitations.length) {
        // Mirror the sync pattern at :1100-1102 / :1180-1184 so citationCellHash
        // and mapping validation (:1375-1380) stay consistent.
        cell = joinReferenceLines(catalogCitations);
        plan.rows[rowIndex][columns.referencesField] = cell;
        if (group.authorization?.mode === "cells" && Object.hasOwn(group.changes ?? {}, rowIndex)) {
          group.changes[rowIndex][columns.referencesField] = cell;
        }
      }
      if (options.exclusiveBooks) {
        // Name the first refused line: the guard already resolved it, so the
        // message can say whether its identity is unresolved or known but
        // outside the instructor's selection.
        const refusedIndex = catalogCitations.findIndex((citation, index) => !priorCitations.has(citation) &&
          !splitPriorFragments[index] && (!selectedBooks[index] || (!permitted.has(selectedBooks[index].id) && !priorBooks.has(selectedBooks[index].id))));
        if (refusedIndex >= 0) {
          const refused = selectedBooks[refusedIndex];
          const reason = !refused
            ? "its identity could not be resolved to a catalog record"
            : `it resolves to ${selectedTitleFor(refused)}, which is not in the instructor-selected books`;
          const permittedTitles = formatPermittedTitles((options.priorityBooks ?? []).filter(book => permitted.has(book?.id)).map(book => book.title));
          const permittedText = permittedTitles
            ? `The instructor-selected books are ${permittedTitles}. `
            : "No instructor-selected books are eligible for the requested source types. ";
          throw new AppError(`${describeRefusalRow(columns.weekField, rowIndex, row)}: the newly added citation ${quoteRefusalLine(catalogCitations[refusedIndex])} was refused because ${reason}. ` +
            `${permittedText}No content was changed.`, 422);
        }
      }
      // "Keep verbatim, verify only the new": EVERY retained line is exempt from
      // the identity/exactness gate, resolved or not. Only new lines face the
      // full identity -> exclusivity -> evidence chain. A retained line with no
      // catalog record (an imperfect DOCX import) is kept verbatim and never
      // reaches the planner, so it can no longer block its own cell's edit.
      const keptFlags = catalogCitations.map((_, index) => keptIndices.has(index));
      if (keptIndices.size) {
        const retainedResolvable = [...keptIndices].filter(index => Boolean(selectedBooks[index])).length;
        const retainedUnresolvable = keptIndices.size - retainedResolvable;
        try { options.onEvent?.("retained_citation_kept", `${describeRefusalRow(columns.weekField, rowIndex, row)}: ${keptIndices.size} retained citation line(s) kept verbatim (${retainedResolvable} resolvable, ${retainedUnresolvable} without catalog records).`); } catch (_) {}
      }
      const activeIndices = newIndices;
      const activeBooks = activeIndices.map(index => selectedBooks[index]);
      // The planner only ever receives lines with a resolved catalog record.
      // New lines are guaranteed resolved by the exactness gate above; a
      // RETAINED line that resolves may still be handed to the planner so a
      // restyle-only edit keeps a valid mapping. A retained line with NO record
      // is structurally excluded here — the planner can never be handed a null
      // book (which crashed topic-citation-planner :311/:832) or be asked to
      // assess evidence for content the instructor did not add.
      const plannerIndices = catalogCitations.map((_, index) => index).filter(index => Boolean(selectedBooks[index]));
      const plannerBooks = plannerIndices.map(index => selectedBooks[index]);
      // Web sources are planned too, so include them in the expected match count.
      const expectedSourceCount = plannerIndices.length + selectedWebSources.length;
      const bibliographyIds = new Set(registry.books.map(book => book.id));
      if (activeBooks.some(book => !book || !independentWeeklySources && !bibliographyIds.has(book.id)) ||
        new Set(activeBooks.map(book => book.id)).size !== activeIndices.length ||
        new Set(selectedWebSources.map(source => source.record.refId)).size !== selectedWebSources.length ||
        !independentWeeklySources && selectedWebSources.some(source => !citationLinesFromReferenceText(referenceText).includes(source.renderedCitation))) {
        // The instructor only sees "not exactly identified"; this log makes
        // every failure mode of this combined check diagnosable offline —
        // unresolved lines, duplicate identities, and membership misses —
        // with the full emitted line and the resolved record per line.
        const unresolved = catalogCitations.filter((citation, index) => !selectedBooks[index]);
        const distinctIds = new Set(selectedBooks.map(book => book?.id).filter(Boolean)).size;
        console.warn(`[ai/references] weekly source exactness: ${catalogCitations.length} emitted line(s), ${unresolved.length} unresolved, ${distinctIds} distinct identities; per-line: ${catalogCitations.map((citation, index) => `${selectedBooks[index]?.id ?? "UNRESOLVED"} ← ${JSON.stringify(String(citation).slice(0, 200))}`).join(" | ")}; prior cell lines: ${JSON.stringify(priorLines)}`);
        // The combined check fails on four server-verifiable facts; name the
        // first one that applies and the line that produced it.
        const perLine = catalogCitations.map((citation, index) => {
          if (keptFlags[index]) return null; // retained lines are exempt (Mechanism A)
          const book = selectedBooks[index];
          if (!book) return { citation, reason: "its identity could not be resolved to a catalog record" };
          if (!independentWeeklySources && !bibliographyIds.has(book.id)) return { citation, reason: `it resolves to ${selectedTitleFor(book)}, which is not in the course bibliography` };
          return null;
        }).find(Boolean);
        const duplicate = catalogCitations.length > 1
          ? catalogCitations.map((citation, index) => ({ citation, book: selectedBooks[index], kept: keptFlags[index] }))
            .filter(entry => !entry.kept)
            .find((entry, index, all) => entry.book && all.findIndex(other => other.book?.id === entry.book.id) !== index)
          : null;
        const repeatedWeb = selectedWebSources.map((source, index) => ({ source, index }))
          .find(({ source }, index, all) => all.findIndex(other => other.source.record.refId === source.record.refId) !== index)?.source;
        const unlistedWeb = independentWeeklySources ? null : selectedWebSources
          .find(source => !citationLinesFromReferenceText(referenceText).includes(source.renderedCitation));
        let detail;
        if (perLine) detail = `${describeRefusalRow(columns.weekField, rowIndex, row)}: the citation ${quoteRefusalLine(perLine.citation)} was refused because ${perLine.reason}.`;
        else if (duplicate) detail = `${describeRefusalRow(columns.weekField, rowIndex, row)}: the citation ${quoteRefusalLine(duplicate.citation)} repeats ${selectedTitleFor(duplicate.book)}, which the same weekly cell already cites; each source may appear only once.`;
        else if (repeatedWeb) detail = `${describeRefusalRow(columns.weekField, rowIndex, row)}: the non-book source ${quoteRefusalLine(repeatedWeb.renderedCitation)} appears more than once in the weekly cell; each source may appear only once.`;
        else if (unlistedWeb) detail = `${describeRefusalRow(columns.weekField, rowIndex, row)}: the non-book source ${quoteRefusalLine(unlistedWeb.renderedCitation)} is not listed in the course bibliography.`;
        else detail = `${describeRefusalRow(columns.weekField, rowIndex, row)}: the weekly citations could not be matched to distinct, exactly identified sources.`;
        throw new AppError(`${detail} Select distinct, exactly identified catalog or verified non-book sources. Complete bibliographies must also contain each weekly source.`, 422);
      }
      const trial = [structuredClone(plan.rows[rowIndex])];
      const requirement = plan.requirements.find(requirement => requirement.rowIndex === rowIndex);
      const planned = await planWeeklyCitations(trial, columns, {
        citationScope: "week",
        ...(requestedConcepts.length ? { requestedConcepts } : {}),
        ...(webConceptUnits ? { webConceptUnits: true, webThemes: webPlanThemes } : {}),
        // The trial is one row, but the cap must scale to the TARGET section's
        // week rows (§82): a 13-row plan allows 39 citations, not 30. Without
        // this, adding a third citation to a ~29-entry registry falsely trips
        // total_limit_exceeded on the single-row finalization pass.
        weekRowCount: plan.rows.length,
        // Membership uses the rendered view below. Book selection and quota
        // accounting must not count retained non-book pages from other rows.
        referenceText: catalogReferenceText,
        renderedReferenceText: referenceText, sourceMembership: independentWeeklySources ? "weekly" : "bibliography",
        // Only lines with a resolved catalog record reach the planner. Retained
        // lines without one are excluded above, so no null book can reach the
        // planner's author/chunk loading (topic-citation-planner :311/:832).
        allowBibliographyAdditions: independentWeeklySources, selectedBooks: plannerBooks, selectedWebSources, bibliographyBooks: registry.books, citationPolicy: policy,
        // §77 B: a no-selection, week-scoped add (the single trial row above)
        // may fall back to the bounded week-gap replay. The model's attached
        // candidate in plannerBooks is a proposal, not an instructor selection.
        noSelectionWeekAdd: !options.exclusiveBooks && (options.priorityBooks ?? []).length === 0 && selectedWebSources.length === 0,
        ...(requirement ? { requirements: [{ ...requirement, rowIndex: 0 }] } : {}),
        courseSubject,
        signal: options.signal, assessmentRun, decisionCache, catalogEvidence: options.catalogEvidence,
        callModel: options.callModel, onEvent: options.onEvent,
      });
      if (!planned) {
        if (requirement?.classification === "assessment") throw new AppError("Specify the assessment's earlier-week scope before adding academic citations. Existing readings were not changed.", 422);
        plan.mappings.set(assignmentKey, null);
        continue; // Administrative rows retain local references.
      }
      const mapping = planned.mappings[0];
      // §49 instructor override (include_anyway). The request payload was
      // hard-validated in the controller: these ids are a SUBSET of the books
      // flagged by the answered clarification on this draft's pending proposal.
      // The assessor itself is untouched - `mapping` still reports no support
      // for these books. The override is layered HERE, at the evidence gate:
      // the book counts as matched, its canonical citation stays in the cell,
      // and the decision is recorded in an event + group metadata (never as a
      // fabricated evidence/assignment in the row mapping).
      const overrideIds = new Set(Array.isArray(options.overrideEvidenceForBookIds) ? options.overrideEvidenceForBookIds : []);
      const unmatchedBooks = plannerBooks.filter(book => !mapping.sources.some(source => source.bookId === book.id));
      const overriddenBooks = unmatchedBooks.filter(book => overrideIds.has(book.id));
      const overriddenBookIds = new Set(overriddenBooks.map(book => book.id));
      const effectiveMatchedCount = mapping.sources.length + overriddenBooks.length;
      if (overriddenBooks.length) {
        for (const book of overriddenBooks) {
          try {
            options.onEvent?.("evidence_override", `${describeRefusalRow(columns.weekField, rowIndex, row)}: ${selectedTitleFor(book)} - instructor override: evidence review found no topic support; included by instructor decision.`);
          } catch (_) {}
        }
        group.metadata = {
          ...group.metadata,
          evidenceOverride: true,
          overrideReason: "instructor_include_anyway",
          overrideBookIds: [...new Set([...(group.metadata?.overrideBookIds ?? []), ...overriddenBookIds])],
        };
      }
      // Partial fulfillment (handoff §29): when at least one requested line was
      // matched, the edit is not refused. The supported subset becomes the
      // proposal exactly as a full match would, and the unsupported remainder
      // travels as a structured question the instructor answers with a new,
      // fully re-guarded request. A zero-match shortfall stays a refusal: a
      // proposal that changes nothing is not a proposal. The question's
      // `reason` is the planner's own deterministic shortfall code for an
      // addition request (`requested_addition_count_unmet`, topic-citation-
      // planner `policyGaps`), never a new model judgment.
      // Partial fulfillment still requires a genuinely EVIDENCE-SUPPORTED book:
      // an override is not allowed to prop up a request that the assessor
      // refused outright. Overridden books are only excluded from the question;
      // they never make the shortfall partial.
      // §79 — with no instructor selection these are the model's candidate
      // books, not "selected books". The same flag travels on the question so
      // the card can use neutral wording.
      const noInstructorSelectionForQuestion = !options.exclusiveBooks && (options.priorityBooks ?? []).length === 0;
      const partialQuestion = expectedSourceCount && mapping.sources.length >= 1 && mapping.sources.length < expectedSourceCount
        ? buildUnsupportedSelectionQuestion({ requestedBooks: withEngineMissingBooks({ requestedBooks: plannerBooks.filter(book => !overriddenBookIds.has(book.id)),
          engineClarification, selectedBooks: options.priorityBooks ?? [] }), sources: mapping.sources,
          requestedLines: plannerIndices.filter(index => !overriddenBookIds.has(selectedBooks[index]?.id) &&
            !mapping.sources.some(source => source.bookId === selectedBooks[index]?.id)).map(index => catalogCitations[index]),
          gateDiagnostics: planned.gateDiagnostics ?? [],
          selectionSource: noInstructorSelectionForQuestion ? "candidate" : "instructor" })
        : null;
      if (partialQuestion && noInstructorSelectionForQuestion) partialQuestion.noInstructorSelection = true;
      if (partialQuestion) {
        // The cell the planner rendered is the supported NEW subset; the
        // unsupported new lines are absent from it by construction. Retained
        // lines are NOT part of the planner's subset — re-append them verbatim
        // in their original positions so a partial match never drops authored
        // content. Keep the plan, the working cell and (for an authorized cell
        // edit) the proposed change in step with that merged cell so the reviewed
        // proposal never shows a new citation the planner did not select.
        const supportedCell = composeCellWithRetained(catalogCitations, keptIndices, selectedBooks,
          new Set([...(mapping.sources ?? []).map(source => source.bookId), ...overriddenBookIds]));
        if (plan.rows[rowIndex]) plan.rows[rowIndex][columns.referencesField] = supportedCell;
        if (group.authorization?.mode === "cells" && Object.hasOwn(group.changes ?? {}, rowIndex)) {
          group.changes[rowIndex][columns.referencesField] = supportedCell;
        }
        // Document-operation groups carry the proposed cell text inside
        // `changes.values[].value.text`, not in a row-keyed change. The engine
        // APPENDS that text to the cell, so the payload must contain only what
        // the cell does not already hold: drop the refused lines and any
        // supported line the prior cell already cites. Otherwise the applied
        // cell duplicates citations and no longer hashes to the mapping, and
        // the apply path rejects it as stale.
        if (group.authorization?.mode === "document_operations") {
          // The planner's instruction is model prose written before any source
          // was verified, so it can still name the refused book. Rebuild it from
          // the supported lines only; it is review metadata, never an apply
          // input (the engine executes `changes.values`). This must happen
          // BEFORE the emptied-operation filter below: an operation whose only
          // line was refused leaves `authorization.operations` empty, and a
          // rewrite that ran afterwards would return early and leave the stale
          // prose in the copy the job persists (live re-gate 2026-11-17, 3/3).
          // Overridden books stay in the proposed cell/payload: they are
          // satisfied-by-override, not unsupported. Their canonical citation is
          // composed from the catalog record - never a visual marker.
          const { composeCatalogCitation: composeOverrideCitation } = require("../references/catalog-format");
          const effectiveRenderedCitations = [...(mapping.renderedCitations ?? []),
            ...overriddenBooks.map(book => composeOverrideCitation(book))];
          rewritePartialOperationInstructions(group, effectiveRenderedCitations, priorLines);
          const emptied = stripUnsupportedOperationLines(group.changes, effectiveRenderedCitations, citations, priorLines);
          // An operation with nothing left to insert is not part of the edit:
          // drop it from the authorization so the group's operation list and
          // payload list stay the same length and the apply path never runs an
          // empty insert.
          if (emptied.length && Array.isArray(group.authorization.operations)) {
            const removed = new Set(emptied);
            group.authorization = { ...group.authorization,
              operations: group.authorization.operations.filter(operation => !removed.has(operation.id)) };
          }
          // `metadata.operations` is the copy the job/proposal persists, and it
          // was snapshotted from the authorization before this finalizer ran.
          // Re-sync it so the persisted review list is exactly the authorized
          // one — same ids, same rewritten instruction, removed ops dropped.
          syncOperationReviewMetadata(group);
        }
        cell = supportedCell;
        // The planner's component matrix covers the supported lines only, so a
        // component the unsupported line was meant to cover is a gap. The
        // validated mapping requires the gap list to name exactly the
        // components no assignment covers: drop a stale gap for a component the
        // supported sources do cover, and record any uncovered one by the
        // planner's own gap reason when it recorded one, otherwise by the count
        // shortfall.
        const covered = new Set(mapping.assignments.map(assignment => assignment.componentId));
        const gapReason = mapping.gaps?.find(gap => !isUnitGap(gap) && !covered.has(gap.componentId))?.reason ?? "requested_addition_count_unmet";
        // v6 — keep a unit gap on its covered component; only a whole-component
        // gap is stale when the component is covered.
        mapping.gaps = mapping.gaps.filter(gap => isUnitGap(gap) ? covered.has(gap.componentId) : !covered.has(gap.componentId));
        const recorded = new Set(mapping.gaps.filter(gap => !isUnitGap(gap)).map(gap => gap.componentId));
        for (const topic of mapping.topics) {
          for (const component of topic.components) {
            if (covered.has(component.id) || recorded.has(component.id)) continue;
            mapping.gaps.push({ componentId: component.id, phrase: component.phrase, status: "unsupported", reason: gapReason });
          }
        }
        // A row the planner called complete is still complete only when this
        // rebuild leaves no gap; the shortfall is recorded as the question, not
        // by re-labelling coverage the planner verified. Existing assignments
        // always make the row `partial`, including when a surviving unit gap is
        // `unavailable`; `unavailable`/`unsupported` describe a row with no
        // assignments.
        mapping.status = rowStatusFromCoverage({ gaps: mapping.gaps, assignments: mapping.assignments });
        partialQuestions.push({ rowIndex, question: partialQuestion });
        try {
          options.onEvent?.("partial_fulfillment", `${describeRefusalRow(columns.weekField, rowIndex, row)}: ${expectedSourceCount} citation${expectedSourceCount === 1 ? " was" : "s were"} requested and ${mapping.sources.length} ${mapping.sources.length === 1 ? "was" : "were"} matched to supported evidence. The supported ${mapping.sources.length === 1 ? "citation is" : "citations are"} proposed; the remaining ${partialQuestion.bookIds.length} selected book${partialQuestion.bookIds.length === 1 ? " is" : "s are"} carried as a question.`);
        } catch (_) {}
      }
      // Web partial: a verified theme that the assessor did not cover leaves a
      // unit gap. Keep the supported mapping/cell/group exactly as planned and
      // report the shortfall as an event; no include-anyway card (book-only).
      const webPartial = !partialQuestion && selectedWebSources.length > 0 && expectedSourceCount > 0 &&
        mapping.sources.length >= 1 && mapping.sources.length < expectedSourceCount &&
        (mapping.status === "partial" || (mapping.gaps ?? []).some(gap => gap.unitId));
      // The override lifts the evidence requirement ONLY for the flagged books
      // named in the payload; `effectiveMatchedCount` counts them alongside the
      // genuinely supported sources. Everything else faces the unchanged gate.
      if (!expectedSourceCount || effectiveMatchedCount !== expectedSourceCount) {
        // §102 / GLM H1 — over-match is success, not a count mismatch. With no
        // instructor selection, a scoped week add whose widened pool verified
        // MORE sources than requested proposes exactly the requested count and
        // carries the rest as a non-blocking note (the `unsupported_selection`
        // card is deliberately NOT reused: these sources ARE supported, so its
        // exclude/include-anyway overrides would be false). Under-match and
        // zero-match keep their existing honest paths below.
        const overMatch = expectedSourceCount > 0 && mapping.sources.length > expectedSourceCount &&
          overriddenBooks.length === 0 && selectedWebSources.length === 0 &&
          !options.exclusiveBooks && (options.priorityBooks ?? []).length === 0;
        if (overMatch) {
          const verifiedCount = mapping.sources.length;
          const { cell: cappedCell, keptCitations, extra } = capOverMatchedMapping({
            mapping, expectedSourceCount, requestedCitations: catalogCitations, priorCitations: priorLines, cellLines: citations,
          });
          cell = cappedCell;
          if (plan.rows[rowIndex]) plan.rows[rowIndex][columns.referencesField] = cappedCell;
          if (group.authorization?.mode === "cells" && Object.hasOwn(group.changes ?? {}, rowIndex)) {
            group.changes[rowIndex][columns.referencesField] = cappedCell;
          }
          if (group.authorization?.mode === "document_operations") {
            // Keep the applied payload byte-identical to the capped cell: drop
            // the extra lines and rewrite the review instruction to the pick.
            rewritePartialOperationInstructions(group, keptCitations, priorLines);
            const emptied = stripUnsupportedOperationLines(group.changes, keptCitations, catalogCitations, priorLines);
            if (emptied.length && Array.isArray(group.authorization.operations)) {
              const removed = new Set(emptied);
              group.authorization = { ...group.authorization,
                operations: group.authorization.operations.filter(operation => !removed.has(operation.id)) };
            }
            syncOperationReviewMetadata(group);
          }
          const additionalSources = extra.map(entry => ({
            bookId: entry.source.bookId ?? entry.source.sourceId,
            title: String(entry.source.title ?? "").trim().slice(0, 200) || null,
            citation: String(entry.citation ?? "").trim().slice(0, 300) || null,
          })).slice(0, 8);
          const notice = {
            kind: "verified_sources_not_requested",
            rowIndex,
            requestedCount: expectedSourceCount,
            verifiedCount,
            proposedSourceIds: mapping.sources.map(source => source.bookId ?? source.sourceId),
            additionalSources,
          };
          group.metadata = { ...group.metadata, overMatchNotice: notice };
          try {
            const titles = additionalSources.map(source => source.title).filter(Boolean).join("; ");
            options.onEvent?.("over_match_notice", `${describeRefusalRow(columns.weekField, rowIndex, row)}: ${verifiedCount} catalog sources were verified for ${expectedSourceCount} requested citation${expectedSourceCount === 1 ? "" : "s"}. Exactly ${expectedSourceCount} ${expectedSourceCount === 1 ? "is" : "are"} proposed (deterministic, requested-first rank pick); ${extra.length} additional verified source${extra.length === 1 ? " was" : "s were"} not added${titles ? `: ${titles}` : ""}. The proposal can be accepted as-is; ask for more if wanted.`);
          } catch (_) {}
        } else if (webPartial) {
          const uncovered = [...new Set((mapping.gaps ?? [])
            .filter(gap => gap.unitId && gap.status !== "covered")
            .map(gap => gap.phrase).filter(Boolean))];
          const uncoveredText = uncovered.length
            ? ` Uncovered theme${uncovered.length === 1 ? "" : "s"}: ${uncovered.join("; ")}.`
            : "";
          try {
            options.onEvent?.("partial_fulfillment", `${describeRefusalRow(columns.weekField, rowIndex, row)}: ${expectedSourceCount} citations were requested and ${mapping.sources.length} could be matched to supported verified evidence; the supported citations are proposed.${uncoveredText}`);
          } catch (_) {}
        } else if (!partialQuestion) {
          // The planner dropped every requested line: it found no supported
          // evidence for the component(s) the lines were meant to cover. Name
          // the row, the requested-versus-matched counts, the matched lines and
          // the component reasons the planner itself recorded.
          const matched = mapping.renderedCitations ?? [];
          const matchedText = matched.length
            ? `The matched source${matched.length === 1 ? " is" : "s are"} ${matched.map(quoteRefusalLine).join("; ")}.`
            : "No requested citation could be matched to supported evidence.";
          const gapReasons = [...new Set((mapping.gaps ?? []).map(gap => String(gap.reason ?? "").replace(/_/g, " ")).filter(Boolean))];
          const reasonText = gapReasons.length ? ` The evidence review recorded: ${gapReasons.join("; ")}.` : "";
          const refusalText = `${describeRefusalRow(columns.weekField, rowIndex, row)}: ${expectedSourceCount} citation${expectedSourceCount === 1 ? " was" : "s were"} requested but only ${mapping.sources.length} could be matched to supported catalog or verified non-book evidence or an explicitly designated course-suitable general reading. ${matchedText}${reasonText} Regenerate the citation edit or update the bibliography together. Your saved content has not changed.`;
          // §49 coherent landing: a pure zero-match evidence refusal used to
          // end as a failed job with NO proposal, which made the instructor
          // override unreachable (there was no card to answer). Keep the
          // assessor and this verbatim refusal text, but surface it as a
          // structured `unsupported_selection` question on a clarification-only
          // proposal so the instructor can choose exclude / move / include
          // anyway. The saved cell is left untouched.
          // Book-only refusals only. Non-book (web) sources keep their existing
          // strict snapshot/identity refusal - the override is a book policy.
          // §78/M3 — with NO instructor selection the model's attached book is
          // only a proposal. Naming it as an unsupported "selected book" is
          // false (and, in the live M3 replay, named a record the gate never
          // judged). Source the question from the candidates the gate ACTUALLY
          // judged and refused, resolved against the verified candidate
          // registry. Genuine instructor selections keep the existing wording
          // and bookIds, so the include_anyway override contract is unchanged.
          const noInstructorSelection = !options.exclusiveBooks && (options.priorityBooks ?? []).length === 0;
          const questionBooks = zeroMatchQuestionBooks({ plannerBooks, gateDiagnostics: planned.gateDiagnostics ?? [],
            registryBooks: registry.books, noInstructorSelection });
          const zeroMatchQuestion = effectiveMatchedCount === 0 && expectedSourceCount > 0 &&
            selectedWebSources.length === 0
            ? buildUnsupportedSelectionQuestion({ requestedBooks: withEngineMissingBooks({ requestedBooks: questionBooks,
              engineClarification, selectedBooks: options.priorityBooks ?? [] }),
              sources: [], requestedLines: catalogCitations,
              gateDiagnostics: planned.gateDiagnostics ?? [],
              selectionSource: noInstructorSelection ? "candidate" : "instructor" })
            : null;
          if (zeroMatchQuestion) {
            if (noInstructorSelection) zeroMatchQuestion.noInstructorSelection = true;
            try { options.onEvent?.("evidence_gate", refusalText); } catch (_) {}
            partialQuestions.push({ rowIndex, question: zeroMatchQuestion });
            options.partialFulfillment = { ...(options.partialFulfillment ?? {}), question: zeroMatchQuestion, refusalMessage: refusalText };
            const originalCell = String(previous?.[columns.referencesField] ?? "");
            // eslint-disable-next-line no-useless-assignment -- pre-existing; keeps the zero-match branch verbatim
            cell = originalCell;
            if (plan.rows[rowIndex]) plan.rows[rowIndex][columns.referencesField] = originalCell;
            if (group.authorization?.mode === "cells" && Object.hasOwn(group.changes ?? {}, rowIndex)) {
              group.changes[rowIndex][columns.referencesField] = originalCell;
            }
            if (group.authorization?.mode === "document_operations") {
              rewritePartialOperationInstructions(group, [], priorLines);
              const emptied = stripUnsupportedOperationLines(group.changes, [], citations, priorLines);
              if (emptied.length && Array.isArray(group.authorization.operations)) {
                const removed = new Set(emptied);
                group.authorization = { ...group.authorization,
                  operations: group.authorization.operations.filter(operation => !removed.has(operation.id)) };
              }
              syncOperationReviewMetadata(group);
            }
            continue;
          }
          throw new AppError(refusalText, 422);
        }
      }
      // Row IDs already exist in operation documents. For legacy delta rows,
      // bind by the planned index without writing outside the authorized cell.
      mapping.rowId = row._rowId ?? `legacy-row:${rowIndex}`;
      mapping.rowIndex = rowIndex;
      mapping.renderedCell = cell;
      mapping.citationCellHash = citationCellHash(cell);
      if (group.authorization?.mode === "section_rows" && Array.isArray(group.changes) &&
        group.changes[rowIndex] && typeof group.changes[rowIndex] === "object") {
        group.changes[rowIndex][columns.referencesField] = cell;
      }
      const validated = validateRowMapping(mapping);
      if (!validated.ok) throw new AppError(validated.error, 422);
      plan.mappings.set(assignmentKey, validated.mapping);
      mappings.push(validated.mapping);
    }
    if (mappings.length) group.metadata = { ...group.metadata, referenceMapping: mappings, referenceReview: [...(group.metadata?.referenceReview ?? []), ...mappings.map(reviewFromMapping)] };
  }
  if (partialQuestions.length) {
    const question = mergeUnsupportedSelectionQuestions(partialQuestions.map(entry => entry.question));
    if (question) {
      // The question rides on the proposal, not on a job error: this run
      // succeeded for the supported subset. The first group carrying a
      // mapping owns it; a proposal with no group has nothing to attach to.
      const owner = groups.find(group => group.metadata?.referenceMapping?.length) ?? groups[0];
      if (owner) owner.metadata = { ...owner.metadata, clarification: question };
      // The caller builds the proposal from these groups, so the question is
      // also returned: a proposal-level field must not depend on which group a
      // renderer happens to read.
      options.partialFulfillment = { ...(options.partialFulfillment ?? {}), question };
      try {
        // §78/M3 — a no-selection question names gate-judged candidates, so it
        // must not call them "selected books". Genuine instructor selections
        // keep the original wording byte-for-byte.
        options.onEvent?.("clarification", clarificationEventText(question));
      } catch (_) {}
    }
  }
}

module.exports = {
  stripRowReferenceMetadata,
  resolveReferenceSelections,
  repairNormalizingReferences,
  rebuildCategorizedReferenceGroups,
  humanizeReferenceKeys,
  clearUnverifiableReferencesOnOutage,
  citationCourseSubjectFrom,
  deriveEmptyInstructionSegmentRows,
  countReferenceEntries,
  trimReferenceEntries,
  capOverMatchedMapping,
  planSectionReferenceCitations,
  liftReferenceMetadata,
  finalizeScopedCitationGroups,
  assertExclusiveReferenceSections,
  decodeMessageEntities,
  messagePlainText,
  isPlaceholderReferenceValue,
  dropPlaceholderReferenceCells,
  quoteRefusalLine,
  formatPermittedTitles,
  describeRefusalRow,
  selectedTitleFor,
  buildUnsupportedSelectionQuestion,
  buildSelectedBookOverrideQuestion,
  scopedRowsFromOverrideWeek,
  zeroMatchQuestionBooks,
  clarificationEventText,
  mergeUnsupportedSelectionQuestions,
  stripUnsupportedOperationLines,
  rewritePartialOperationInstructions,
  syncOperationReviewMetadata,
  normalizeDeterministicOutputFormatting,
  normalizeOperationGroupsFormatting,
};
