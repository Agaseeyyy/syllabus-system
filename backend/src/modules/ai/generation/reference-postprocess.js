"use strict";

// Deterministic reference post-processing shared by the section and chunked
// generation paths. Both paths apply the same sequence: unconditional
// idempotent repair, categorized-group rebuild for example-carrying variables,
// and author-span humanization. Grounding gaps and retry loops stay
// path-specific (they differ by construction), but the fix-up passes below
// are identical.

const { repairReferencesFromCatalog, parseCatalogEntries } = require("../references");
const { resolveRefIdSelection } = require("../references/reference-repair");
const { humanizeReferenceEntries } = require("../references/reference-humanizer");

// Template-example variables carry institutional content (websites, tools)
// copied verbatim; grounding passes must not treat them as catalog citations.
function hasTemplateExampleContent(entry) {
  if (entry?.resourceContent) return entry.resourceContent === "mixed";
  return typeof entry?.exampleContent === "string" && entry.exampleContent.trim().length >= 40;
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
function resolveReferenceSelections(keys, result, toolTexts) {
  const entries = parseCatalogEntries(toolTexts);
  for (const key of keys) {
    if (typeof result[key] !== "string") continue;
    const resolved = resolveRefIdSelection(result[key], entries);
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
    const bookCount = (result[key].match(/biblionumber=\d+/g) ?? []).length;
    const hasGroups = /<h[1-6]/i.test(result[key]);
    if (bookCount >= 10 && hasGroups) continue;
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
    }
  }
}

/**
 * Catalog honesty backstop: zero parseable catalog entries across every
 * lookupBook result (absent tool, outage, empty results) means reference
 * entries are unverifiable memory output. Fail closed to an honest empty
 * section. Template-example variables are exempt.
 */
function clearUnverifiableReferencesOnOutage(referenceEntries, result, { toolTexts, logLabel, onEvent = null }) {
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

module.exports = {
  resolveReferenceSelections,
  repairNormalizingReferences,
  rebuildCategorizedReferenceGroups,
  humanizeReferenceKeys,
  clearUnverifiableReferencesOnOutage,
  countReferenceEntries,
  trimReferenceEntries,
};
