"use strict";

const { KOHA_TAG, KOHA_MIN_CITES, SUPP_MAX_CITES, REFERENCE_TOTAL_ENTRIES, REF_MIN_RECENT_ENTRIES, REF_RECENCY_WINDOW_YEARS, MAX_SOURCES_PER_WEEK, WEEK_SCOPE_BASE_CITATION_LIMIT } = require("./constants");
const { catalogCitationId, catalogCitationIds, canonicalCitation } = require("./citation-registry");
const { extractCatalogLinkId, matchesFormattedCitation } = require("./citation-matching");
const { composeCatalogCitation } = require("./catalog-format");

// The effective total allowance for the registry being counted. Week scope
// combines the bibliography with every weekly citation and the real BSCS
// syllabi cite 2-4 books per week, so the allowance scales with the number of
// week rows in the target section: max(referenceLimit, 30, weekRowCount * 3).
// A 13-row plan allows 39, a 19-row term 57 — the old fixed 30 blocked a
// legitimate late-week citation once ~30 bibliography entries were present.
// Bibliography scope keeps the 15-entry cap. The planner's total_limit_exceeded
// check MUST use this same value, otherwise a combined registry is compared
// against a bibliography-only base and a false positive is reported.
function effectiveCitationLimit({ referenceLimit = REFERENCE_TOTAL_ENTRIES, weekScope = false, weekRowCount = 0 } = {}) {
  return weekScope
    ? Math.max(referenceLimit, WEEK_SCOPE_BASE_CITATION_LIMIT, weekRowCount * MAX_SOURCES_PER_WEEK)
    : Math.min(referenceLimit, REFERENCE_TOTAL_ENTRIES);
}

// A bounded set-cover heuristic over assessed edges, never a second semantic
// judge. Each exchange protects all selected/cited identities and policy floors.
function selectCitationSources(candidates, { bibliographyLines, bibliographyBooks, writableLines = bibliographyLines,
  protectedCitationIds = [], allowAdditions = true, referenceLimit = REFERENCE_TOTAL_ENTRIES, requiredBookIds = null, maxAdditions = null, bibliographyByLine = null, rebuildBibliography = false,
  weekScope = false, maxSourcesPerWeek = 1, weekRowCount = 0 }) {
  const campus = book => book.sourceTags?.includes(KOHA_TAG) === true;
  const recentFloor = new Date().getFullYear() - REF_RECENCY_WINDOW_YEARS;
  const recent = book => Number(book?.publishYear) >= recentFloor;
  const byLine = new Map(bibliographyLines.map(line => [line, bibliographyByLine?.get(line) ?? bibliographyBooks.find(book =>
    catalogCitationIds(book).includes(extractCatalogLinkId(line)) || canonicalCitation(book) === line ||
    matchesFormattedCitation(line, { title: book.title, year: book.publishYear, citation: composeCatalogCitation(book) }))]));
  const current = new Map(byLine);
  const selected = new Map();
  const covered = new Set();
  // Week scope keeps supplementary verified sources per week: the real BSCS
  // syllabi cite 2-4 books inside one week's References cell even though they
  // cover the same week, so a zero-gain candidate is not redundant there.
  const installedPerRow = new Map();
  const bumpRows = candidate => { for (const edge of candidate.edges) installedPerRow.set(edge.rowIndex, (installedPerRow.get(edge.rowIndex) ?? 0) + 1); };
  const rowHasCapacity = candidate => [...new Set(candidate.edges.map(edge => edge.rowIndex))]
    .some(rowIndex => (installedPerRow.get(rowIndex) ?? 0) < maxSourcesPerWeek);
  const protectedIds = new Set(protectedCitationIds);
  const additions = [];
  const removals = [];
  // Read-only refusal capture: why a supported book failed to install, so
  // bibliography_constraint gaps can be attributed to a concrete cause.
  const refusals = [];
  // A newly generated bibliography is a candidate list, not authored content
  // or general-reading authorization. Select from supported edges instead of
  // letting an earlier quota-filled list consume every available slot.
  if (rebuildBibliography && !requiredBookIds && allowAdditions) {
    for (const [line, book] of current) {
      if (protectedIds.has(book ? catalogCitationId(book) : extractCatalogLinkId(line))) continue;
      current.delete(line);
      removals.push(line);
    }
  }
  const limit = effectiveCitationLimit({ referenceLimit, weekScope, weekRowCount });
  const maxSupplementary = weekScope ? 10 : SUPP_MAX_CITES;
  const key = edge => `${edge.rowIndex}:${edge.componentId}`;
  const aliases = book => [...catalogCitationIds(book), ...[book.isbn10, book.isbn13].filter(Boolean).map(isbn => `isbn:${isbn.replace(/[\s-]/g, "")}`), `book:${book.id}`];
  const count = predicate => [...current].filter(([line, book]) => predicate(book, line)).length;
  const supplementary = () => count((book, line) => book ? !campus(book) : !extractCatalogLinkId(line)?.startsWith("b:"));
  const canRemove = (line, oldBook, replacement) => {
    if (maxAdditions !== null) return false; // An addition request never authorizes replacement.
    const id = oldBook ? catalogCitationId(oldBook) : extractCatalogLinkId(line);
    if (!oldBook || !writableLines.includes(line) || protectedIds.has(id)) return false;
    if (!campus(replacement) && supplementary() >= maxSupplementary && campus(oldBook)) return false;
    if (campus(oldBook) && !campus(replacement) && count(book => book && campus(book)) <= KOHA_MIN_CITES) return false;
    if (recent(oldBook) && !recent(replacement) && count(book => book && recent(book)) <= REF_MIN_RECENT_ENTRIES) return false;
    return true;
  };
  const install = candidate => {
    const id = catalogCitationId(candidate.book);
    const line = canonicalCitation(candidate.book);
    const present = [...current].some(([text, book]) => book?.id === candidate.book.id || extractCatalogLinkId(text) === id || text === line);
    const refuse = (reason, conflictWith) => {
      if (refusals.some(refusal => refusal.bookId === candidate.book.id)) return false;
      const entry = { bookId: candidate.book.id, title: candidate.book.title, reason, edges: candidate.edges.map(key) };
      if (conflictWith) entry.conflictWith = conflictWith;
      refusals.push(entry);
      return false;
    };
    const clashes = book => book && book.id !== candidate.book.id && aliases(book).some(alias => aliases(candidate.book).includes(alias));
    const byLineClash = [...byLine.values()].find(clashes);
    if (byLineClash) return refuse("alias_conflict", byLineClash.id);
    const selectedClash = [...selected.values()].find(other => clashes(other.book));
    if (selectedClash) return refuse("alias_conflict", selectedClash.book.id);
    if (!present) {
      const currentClash = [...current.values()].find(clashes);
      if (currentClash) return refuse("alias_conflict", currentClash.id);
      if (!allowAdditions || current.size > limit || maxAdditions !== null && additions.length >= maxAdditions) return refuse("additions_disallowed");
      const needsExchange = current.size === limit || !campus(candidate.book) && supplementary() >= maxSupplementary;
      const exchange = needsExchange ? [...current].find(([text, book]) => canRemove(text, book, candidate.book)) : null;
      if (needsExchange && !exchange) return refuse(current.size === limit ? "at_limit_no_exchange" : "supplementary_cap");
      if (exchange) { current.delete(exchange[0]); removals.push(exchange[0]); }
      current.set(line, candidate.book);
      additions.push(line);
    }
    selected.set(candidate.book.id, candidate);
    protectedIds.add(id);
    candidate.edges.forEach(edge => covered.add(key(edge)));
    return true;
  };
  if (requiredBookIds) {
    for (const id of requiredBookIds) {
      const candidate = candidates.find(candidate => candidate.book.id === id);
      if (candidate && (candidate.edges.length || candidate.generalReading)) install(candidate);
    }
  } else {
    const remaining = [...candidates];
    while (remaining.length) {
      const gain = candidate => new Set(candidate.edges.map(key).filter(id => !covered.has(id))).size;
      remaining.sort((a, b) => Number(campus(b.book)) - Number(campus(a.book)) || gain(b) - gain(a) ||
        Number(recent(b.book)) - Number(recent(a.book)) || a.book.id.localeCompare(b.book.id));
      const candidate = remaining.shift();
      if (gain(candidate) > 0) { install(candidate); bumpRows(candidate); continue; }
      if (weekScope && rowHasCapacity(candidate) && install(candidate)) bumpRows(candidate);
    }
  }
  return { selected, additions, removals, refusals };
}

module.exports = { selectCitationSources, effectiveCitationLimit };
