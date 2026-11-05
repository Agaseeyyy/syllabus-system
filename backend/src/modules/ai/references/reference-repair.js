"use strict";

// Deterministic repair for when model fabrication survives retries.
// Keep only citation lines grounded in tool results, then refill required
// entries from verified catalog books (KOHA first, supplementary last), so
// real catalog records replace unverified model output.
//
// The restore pool is topic-driven: for each uncovered topic the repair
// restores matching books from the chunk store. Raw tool results backfill
// remaining slots only when they match plan topics, so unrelated catalog
// titles never enter the final list.

const {
  KOHA_TAG,
  KOHA_MIN_CITES,
  SUPP_MAX_CITES,
  REFERENCE_TOTAL_ENTRIES,
  TOPIC_MATCH_LIMIT,
  TOPIC_DESCRIPTION_LIMIT,
  TOPIC_SEARCH_CONCURRENCY,
  TOPIC_MATCH_MIN_SIMILARITY,
} = require("./constants");
const {
  normalizeTitle,
  isCitationForTitle,
  extractCatalogLinkId,
  parseCatalogEntries,
} = require("./citation-matching");
const { isBookCitationLine } = require("./reference-verification");
const { extractAcademicSubtopics, contextualTopicQueries, mergeTopicDescriptionMatches } = require("./plan-topics");
const { citationLinesFromReferenceText } = require("./citation-matching");
const { humanizeReferenceEntries } = require("./reference-humanizer");
const { bookMeetsCitationPolicy } = require("./citation-policy");

// Resolve [RefId:XXX] bullets into full catalog citations.
// The model picks books by record-specific RefId; the code writes the
// citation text, so transcription errors are structurally impossible.
// Returns the resolved HTML string, or null when no selection bullets exist.
function resolveRefIdSelection(referenceText, catalogEntries, referenceEvidence = []) {
  const text = String(referenceText ?? "");
  if (!/\[RefId:[^\]]+\]/i.test(text)) return null;
  const entryByRefId = new Map();
  for (const entry of catalogEntries) {
    if (!entry.refId) continue;
    const id = String(entry.refId).toUpperCase();
    const previous = entryByRefId.get(id);
    if (previous && (previous.bookId !== entry.bookId || previous.citation !== entry.citation)) {
      throw new AppError(`Catalog selection ${id} identifies multiple records. Search again and select a record-specific RefId.`, 422);
    }
    entryByRefId.set(id, entry);
  }
  let unknownIds = 0;
  const resolved = text.replace(
    /\[RefId:\s*([^\]]+)\]/gi,
    (match, rawId) => {
      const id = String(rawId).trim().toUpperCase();
      const entry = entryByRefId.get(id);
      if (!entry) {
        unknownIds += 1;
        return "";
      }
      if (entry.bookId && entry.citation) referenceEvidence.push({ bookId: entry.bookId, renderedCitation: humanizeReferenceEntries(entry.citation).trim() });
      return entry.citation || entry.title || "";
    },
  );
  if (unknownIds > 0) {
    console.warn(`[ai/references] selection resolver: ${unknownIds} unknown RefId(s) dropped`);
  }
  // Clean artifacts: empty <li></li> pairs left by unknown ids, and
  // duplicated blank bullets.
  return resolved
    .replace(/<li>\s*<\/li>/gi, "")
    .replace(/<li>\s*<br\s*\/?>\s*<\/li>/gi, "");
}
const { searchChunks, embedOne, findBooksByVectorSimilarity } = require("../../book-lookup");
const { prisma } = require("../../../shared/lib/db");
const { Prisma } = require("../../../shared/lib/db/generated/prisma");
const { AppError } = require("../../../shared/utils/AppError");
const { selectRelevantCatalogBooks } = require("./catalog-relevance");
const { buildSubjectAuthorityLines } = require("./subject-anchor");

// Topic similarity alone admits books aimed at unrelated professions.
// Repair must assess candidates against the course just like lookupBook.
async function findSubjectAnchoredEntries(entries, courseSubject) {
  if (!courseSubject?.title && !courseSubject?.description) return null;
  if (!entries.length) return null;
  const ids = new Set(entries.map(entry => extractCatalogLinkId(entry.link)).filter(Boolean));
  const records = ids.size ? await prisma.$queryRaw(Prisma.sql`
    SELECT title, subtitle, description, isbn10, isbn13, "sourceUrls" FROM book
    WHERE ${Prisma.join([...ids].map(id => Prisma.sql`"sourceUrls"::text ILIKE ${`%${id.slice(2)}%`}`), " OR ")}
  `) : [];
  const byId = new Map();
  for (const book of records) {
    for (const id of new Set((Array.isArray(book.sourceUrls) ? book.sourceUrls : []).map(extractCatalogLinkId).filter(id => ids.has(id)))) {
      const records = byId.get(id) ?? [];
      records.push(book);
      byId.set(id, records);
    }
  }
  const candidates = entries.map(entry => {
    const records = byId.get(extractCatalogLinkId(entry.link)) ?? [];
    const book = records[0];
    const normalize = value => String(value ?? "").replace(/\s+/g, " ").trim();
    const isbns = field => new Set(records.map(record => normalize(record[field]).replace(/-/g, "").toUpperCase()).filter(Boolean));
    const isbn10 = isbns("isbn10");
    const isbn13 = isbns("isbn13");
    const linkedIsbns = !isbn10.size || !isbn13.size || records.some(record => record.isbn10 && record.isbn13);
    const compatible = book && (records.length === 1 || normalizeTitle(entry.title) === normalizeTitle(book.title)) && records.every(record => normalizeTitle(record.title) === normalizeTitle(book.title) && normalize(record.subtitle) === normalize(book.subtitle)) && isbn10.size <= 1 && isbn13.size <= 1 && linkedIsbns;
    let description = null;
    if (compatible) {
      const paragraphs = records.map(record => String(record.description ?? "").split(/\n+/).map(normalize).filter(Boolean));
      if (records.every(record => normalize(record.description) === normalize(book.description))) description = book.description ?? null;
      else description = paragraphs[0].filter(paragraph => paragraphs.every(parts => parts.includes(paragraph))).join("\n") || null;
    }
    return { title: entry.title, subtitle: compatible ? book.subtitle ?? null : null, description };
  });
  const selected = new Set(await selectRelevantCatalogBooks(candidates, courseSubject));
  return new Set(entries.filter((entry, index) => selected.has(candidates[index])));
}

// Books whose content matches the uncovered topics, as catalog entries in
// the same shape parseCatalogEntries produces (citation lines composed here
// — the model never saw these, so no pre-composed Citation text exists).
// Each entry is tagged with the topic it grounds; ordered so topic 1's
// books come first. One entry per topic is guaranteed into the final list
// by the repair regardless of count arithmetic.
// KOHA titles carry the MARC statement of responsibility
// ("Title / Author Name"), which is authoritative. Prefer it over
// relational author records; strip the suffix so the author does not
// display twice.
function splitTitleAuthors(book) {
  const sorMatch = /\s+\/\s+(.+)$/.exec(book.title ?? "");
  const title = sorMatch ? book.title.slice(0, sorMatch.index) : book.title;
  const authors = sorMatch
    ? sorMatch[1].trim()
    : (book.authors ?? []).map((author) => author?.name ?? author).filter(Boolean).join(", ");
  return { title, authors };
}

// One citation line in the catalog format every shipped reference must keep.
function buildCitationLine({ authors, publisher, year, title, url }) {
  return [
    authors || publisher || "(no author)",
    year ?? "(unknown year)",
    title,
    publisher ?? "",
    url ?? "",
  ]
    .filter((part) => part !== "")
    .join(". ")
    .replace(/\.\./g, ".")
    .replace(/[.,;:]+$/, "")
    .concat(".");
}

// Fetch books preserving the search result order that ranked them.
async function fetchBooksInIdsOrder(bookIds) {
  const books = await prisma.book.findMany({
    where: { id: { in: bookIds } },
    include: { authors: true },
  });
  const orderById = new Map();
  bookIds.forEach((id, index) => { if (!orderById.has(id)) orderById.set(id, index); });
  books.sort((a, b) => (orderById.get(a.id) ?? 0) - (orderById.get(b.id) ?? 0));
  return books;
}

async function findTopicDrivenEntries(uncoveredTopics, campusMatches, descriptionTitles, planTopics) {
  const entries = [];
  const topics = uncoveredTopics ?? [];
  const contextualQueries = contextualTopicQueries(planTopics);
  for (let offset = 0; offset < topics.length; offset += TOPIC_SEARCH_CONCURRENCY) {
    const results = await Promise.all(topics.slice(offset, offset + TOPIC_SEARCH_CONCURRENCY).map(async topic => {
      let searchStatus;
      let matches = [];
      try {
        matches = await searchChunks(topic, {
          limit: TOPIC_MATCH_LIMIT,
          minSimilarity: TOPIC_MATCH_MIN_SIMILARITY,
          sourceTag: KOHA_TAG,
          onStatus: status => { searchStatus = status; },
        });
      } catch (err) {
        console.warn(`[ai/references] topic-driven repair search failed for "${topic}":`, err?.message);
      }
      let descriptionMatches = [];
      try {
          const searchDescriptions = query => prisma.$queryRaw(Prisma.sql`
              SELECT id, title FROM book
              WHERE "sourceTags"::jsonb ? ${KOHA_TAG} AND description IS NOT NULL
                AND to_tsvector('english', description) @@ websearch_to_tsquery('english', ${query})
              ORDER BY ts_rank(to_tsvector('english', description), websearch_to_tsquery('english', ${query})) DESC, id
              LIMIT ${TOPIC_DESCRIPTION_LIMIT}
            `);
          try {
            descriptionMatches = await searchDescriptions(topic);
          } catch (error) {
            console.warn("[ai/references] exact topic description search failed:", error?.message);
          }
          const contextualQuery = contextualQueries.get(topic);
          if (contextualQuery) {
            try {
              const contextualMatches = await searchDescriptions(contextualQuery);
              descriptionMatches = mergeTopicDescriptionMatches(contextualMatches, descriptionMatches, TOPIC_DESCRIPTION_LIMIT);
            } catch (error) {
              console.warn("[ai/references] contextual topic search failed:", error?.message);
            }
          }
          const normalizedTopic = topic.replace(/(?<=[\p{L}\p{N}])\/(?=[\p{L}\p{N}])/gu, " ");
          if (normalizedTopic !== topic) {
            try {
              descriptionMatches = mergeTopicDescriptionMatches(descriptionMatches, await searchDescriptions(normalizedTopic), TOPIC_DESCRIPTION_LIMIT);
            } catch (error) {
              console.warn("[ai/references] normalized topic search failed:", error?.message);
            }
          }
          if (!descriptionMatches.length) {
            const fallback = /,\s*/.test(topic) ? topic.replace(/,\s*/g, " OR ") : topic.match(/[\p{L}\p{N}]{6,}/u)?.[0];
            if (fallback && fallback !== topic) descriptionMatches = await searchDescriptions(fallback);
          }
      } catch (error) {
        console.warn(`[ai/references] topic description search failed:`, error?.message);
      }
      if (searchStatus && !searchStatus.vectorFailed && !searchStatus.keywordFailed) {
        campusMatches.set(topic, [...matches, ...descriptionMatches.map(book => ({ bookId: book.id, bookTitle: book.title }))]);
      }
      descriptionTitles.set(topic, descriptionMatches.map(book => book.title));
      const bookIds = [...new Set([...descriptionMatches.map(book => book.id), ...matches.map(match => match.bookId)].filter(Boolean))];
      try {
        return { topic, books: bookIds.length ? await fetchBooksInIdsOrder(bookIds) : [] };
      } catch (err) {
        console.warn(`[ai/references] topic-driven repair catalog fetch failed for "${topic}":`, err?.message);
        return { topic, books: [] };
      }
    }));
    // Deduplicate in topic order, independent of search completion order.
    for (const { topic, books } of results) {
      const seenIds = new Set();
      for (const book of books) {
        if (seenIds.has(book.id)) continue;
        seenIds.add(book.id);
        const { title, authors } = splitTitleAuthors(book);
        const url = Array.isArray(book.sourceUrls) ? book.sourceUrls.find(Boolean) : undefined;
        const citation = buildCitationLine({ authors, publisher: book.publisher, year: book.publishYear, title, url });
        entries.push({ bookId: book.id, sourceTags: book.sourceTags, year: book.publishYear ?? null,
          title, citation, link: url ?? null, isKoha: book.sourceTags?.includes(KOHA_TAG) === true, topic });
      }
    }
  }
  return entries;
}

// Catalog titles whose content matches at least one plan topic. This is the
// relevance floor for kept lines and restored entries; catalog searches can
// return unrelated books, and this filter keeps them out of the restore set.
async function findRelevantCatalogTitles(planTopics, campusMatches, descriptionTitles) {
  const topics = [...new Set((planTopics ?? []).flatMap(entry => extractAcademicSubtopics(
    typeof entry === "string" ? entry : entry?.text,
    typeof entry === "string" ? null : entry?.rowType,
  )))];
  const results = Array(topics.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(TOPIC_SEARCH_CONCURRENCY, topics.length) }, async () => {
    while (next < topics.length) {
      const index = next++;
      const topicText = topics[index];
      try {
        const searches = await Promise.allSettled([
          searchChunks(topicText, { limit: TOPIC_MATCH_LIMIT, minSimilarity: TOPIC_MATCH_MIN_SIMILARITY }),
          campusMatches.has(topicText) ? Promise.resolve(campusMatches.get(topicText)) : searchChunks(topicText, { limit: TOPIC_MATCH_LIMIT, minSimilarity: TOPIC_MATCH_MIN_SIMILARITY, sourceTag: KOHA_TAG }),
        ]);
        results[index] = [...(descriptionTitles.get(topicText) ?? []), ...searches.flatMap(result => result.status === "fulfilled" ? result.value.map(match => match.bookTitle).filter(Boolean) : [])];
      } catch (_) { results[index] = []; }
    }
  }));
  return results.flat();
}

// First entry per uncovered topic — these are guaranteed into the repaired
// list ahead of all count arithmetic.
function pickGuaranteedTopicEntries(topicEntries) {
  const picked = [];
  const seenTopics = new Set();
  const seenTitles = new Set();
  for (const entry of topicEntries) {
    if (seenTopics.has(entry.topic)) continue;
    const title = normalizeTitle(entry.title);
    if ([...seenTitles].some(existing => existing === title || (existing && title && (existing.includes(title.slice(0, 40)) || title.slice(0, 40).includes(existing.slice(0, 40)))))) continue;
    seenTopics.add(entry.topic);
    seenTitles.add(title);
    picked.push(entry);
  }
  return picked;
}

// Catalog entry a citation line grounds in — exact link first, then title
// containment. Null when the line grounds in nothing.
function findGroundedCatalogEntry(line, catalogEntries, referenceEvidence = []) {
  const rendered = humanizeReferenceEntries(line).trim();
  const selected = referenceEvidence.filter(item => item.renderedCitation === rendered);
  const linkId = extractCatalogLinkId(line);
  const matches = catalogEntries.filter(entry => selected.length
    ? selected.some(item => item.bookId === entry.bookId) && humanizeReferenceEntries(entry.citation).trim() === rendered
    : linkId ? entry.link && extractCatalogLinkId(entry.link) === linkId : isCitationForTitle(line, entry.title));
  if (new Set(matches.map(entry => entry.bookId ?? entry.citation)).size > 1) {
    const error = new AppError(`Citation identity is ambiguous for ${linkId ?? "this title"}. Select a record-specific RefId before continuing.`, 422);
    error.reasonCode = "CITATION_IDENTITY_AMBIGUOUS";
    error.data = { citation: line, candidateBookIds: matches.map(entry => entry.bookId).filter(Boolean) };
    console.warn("[ai/references] ambiguous repair identity", JSON.stringify(error.data));
    throw error;
  }
  return matches[0] ?? null;
}

function limitCatalogCitations(lines, entries, limit, requiredCampusMinimum = 0, preferredIds = new Set(), referenceEvidence = []) {
  const preferred = lines.filter(line => preferredIds.has(extractCatalogLinkId(line)));
  const requiredKoha = [];
  const campusTitles = new Set();
  for (const line of [...new Set([...preferred, ...lines])]) {
    const entry = findGroundedCatalogEntry(line, entries, referenceEvidence);
    const title = normalizeTitle(entry?.title);
    if (!entry?.isKoha || campusTitles.has(title)) continue;
    campusTitles.add(title);
    requiredKoha.push(line);
    if (requiredKoha.length === KOHA_MIN_CITES) break;
  }
  const supplementary = new Set([...new Set([...preferred, ...lines])].filter(line => !findGroundedCatalogEntry(line, entries, referenceEvidence)?.isKoha).slice(0, SUPP_MAX_CITES));
  const eligible = lines.filter(line => findGroundedCatalogEntry(line, entries, referenceEvidence)?.isKoha || supplementary.has(line));
  const selected = new Set([...new Set([...requiredKoha, ...preferred.filter(line => eligible.includes(line)), ...eligible])].slice(0, limit));
  const limited = [...new Set(lines.filter(line => selected.has(line)))];
  const campusCount = new Set(limited.map(line => findGroundedCatalogEntry(line, entries, referenceEvidence)).filter(entry => entry?.isKoha).map(entry => normalizeTitle(entry.title))).size;
  if (campusCount < requiredCampusMinimum) {
    const error = new AppError(`The repaired reference list contains ${campusCount} distinct eligible CSPC Koha books; at least ${requiredCampusMinimum} are required. Retry reference generation or expand relevant catalog holdings. Supplementary sources cannot replace this minimum. Your saved references have not changed.`, 422);
    error.reasonCode = "REFERENCE_MINIMUM_NOT_MET";
    throw error;
  }
  return limited;
}

/**
 * Repair a references key in place: keep only citation lines that ground in
 * tool results AND match the course's plan topics (when provided), then
 * restore the rest — topic-driven entries first (uncovered topics'
 * content-matched books), then on-topic tool-returned KOHA entries,
 * supplementary last. When nothing on-topic is verifiable (poisoned tool
 * results, zero topic matches), the section is cleared to honest-empty
 * instead of shipping off-topic or unverifiable entries.
 * @param {{keys: string[]}} chunk - the references chunk
 * @param {object} result - generated suggestion object (mutated)
 * @param {string[]} toolTexts - raw lookupBook outputs
 * @param {string[]} [uncoveredTopics] - topics the verifier flagged as
 *   uncovered; drives the primary restore pool
 * @param {string[]} [planTopics] - ALL plan topics; the relevance floor for
 *   kept lines and restored raw tool entries (omitted = no relevance filter)
 * @param {{title?: string|null, code?: string|null, description?: string|null}} [courseSubject]
 *   the course generated. Enables the subject floor for catalog entries.
 *   Off-course titles are dropped even when content matches.
 *   Set to null to disable (for example, legacy callers).
 * @returns {{kept: number, restored: number, cleared?: boolean}|null} repair summary, null when nothing was repairable
 */
async function repairReferencesFromCatalog(chunk, result, toolTexts, uncoveredTopics = [], planTopics = null, courseSubject = null, entryByName = null, options = {}) {
  const referenceEvidenceByKey = options.referenceEvidenceByKey ?? {};
  const requestedLimit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : null;
  chunk = { ...chunk, keys: (chunk.keys ?? []).filter(key => entryByName?.get(key)?.resourceContent !== "tools") };
  if (chunk.keys.length === 0) return null;
  const policy = options.citationPolicy;
  // The final component selector reports policy shortfalls after source
  // assessment; this intermediate normalizer must not invent quota fillers.
  const campusMinimum = !options.deferDiscovery && (courseSubject?.title || courseSubject?.description) ? KOHA_MIN_CITES : 0;
  const entryAllowed = entry => bookMeetsCitationPolicy({ id: entry.bookId, title: entry.title,
    publishYear: entry.year, sourceTags: entry.sourceTags ?? (entry.isKoha ? [KOHA_TAG] : []) }, policy) &&
    (!policy?.excludedBookIds.length || Boolean(entry.bookId));
  const catalogEntries = parseCatalogEntries(toolTexts).filter(entryAllowed);
  const preferredBooks = (options.preferredBookIds?.length ? await fetchBooksInIdsOrder(options.preferredBookIds) : []).filter(book => bookMeetsCitationPolicy(book, policy));
  const preferredIds = new Set(preferredBooks.flatMap(book => (book.sourceUrls ?? []).map(extractCatalogLinkId)).filter(Boolean));
  const preferredCitationIds = new Set(options.preferredCitationIds ?? []);
  const preferredBookByCitationId = new Map(preferredBooks.flatMap(book => (book.sourceUrls ?? []).map(url => [extractCatalogLinkId(url), book.id]).filter(([id]) => id)));
  const lookupIds = new Set(catalogEntries.map(entry => extractCatalogLinkId(entry.link)).filter(Boolean));
  // Previously supported books may not appear in this lookup's limited pool.
  // Add only exact identifiers already present in the current bibliography;
  // the normal subject and topic eligibility checks still apply below.
  const existingReferenceIds = new Set((chunk.keys ?? []).flatMap(key =>
    citationLinesFromReferenceText(result[key]).map(extractCatalogLinkId).filter(Boolean),
  ));
  for (const book of preferredBooks) {
    const urls = (Array.isArray(book.sourceUrls) ? book.sourceUrls : []).filter(value => existingReferenceIds.has(extractCatalogLinkId(value)));
    const exact = urls.filter(value => preferredCitationIds.has(extractCatalogLinkId(value)));
    for (const url of exact.length ? exact : urls.slice(0, 1)) {
      const id = extractCatalogLinkId(url);
      if (!id || catalogEntries.some(entry => extractCatalogLinkId(entry.link) === id)) continue;
      const { title, authors } = splitTitleAuthors(book);
      catalogEntries.push({ bookId: book.id, sourceTags: book.sourceTags, title, link: url, isKoha: Array.isArray(book.sourceTags) && book.sourceTags.includes(KOHA_TAG), year: book.publishYear ?? null, citation: buildCitationLine({ authors, publisher: book.publisher, year: book.publishYear, title, url }) });
    }
  }
  // Selection flow: [RefId:...] bullets resolve to full catalog citations
  // before any verification or repair logic runs.
  for (const key of chunk.keys ?? []) {
    if (typeof result[key] !== "string") continue;
    const resolvedSelection = resolveRefIdSelection(result[key], catalogEntries, referenceEvidenceByKey[key] ??= []);
    if (resolvedSelection !== null) {
      result[key] = resolvedSelection;
      console.warn(`[ai/references] selection flow (${key}): RefId bullets resolved to catalog citations`);
    }
  }
  const campusMatches = new Map();
  const descriptionTitles = new Map();
  const topicEntries = (!options.deferDiscovery && uncoveredTopics.length > 0 ? await findTopicDrivenEntries(uncoveredTopics, campusMatches, descriptionTitles, planTopics) : []).filter(entryAllowed);
  if (catalogEntries.length === 0 && topicEntries.length === 0) {
    // No verifiable entries exist to use for repair.
    // If the model wrote reference lines, they are ungrounded.
    // Fail closed: clear the reference keys so unverified lines do not ship.
    // QA finding: this early exit previously left fabricated lines in output.
    let clearedAny = false;
    for (const key of chunk.keys) {
      const value = result[key];
      const hasContent =
        typeof value === "string" ? value.trim().length > 0 : Array.isArray(value) && value.length > 0;
      if (!hasContent) continue;
      console.warn(`[ai/references] repair has no verifiable entries; clearing ungrounded references (${key})`);
      result[key] = typeof value === "string" ? "" : [];
      clearedAny = true;
    }
    if (clearedAny) {
      result.__referencesClearedByOutage = true;
      return { kept: 0, restored: 0, cleared: true };
    }
    return null;
  }

  const relevantTitles =
    !options.deferDiscovery && Array.isArray(planTopics) && planTopics.length > 0 && catalogEntries.length > 0
      ? await findRelevantCatalogTitles(planTopics, campusMatches, descriptionTitles)
      : null;
  // Apply the same contextual eligibility rule to kept and restored books.
  const subjectAnchoredEntries = await findSubjectAnchoredEntries(
    [...catalogEntries, ...topicEntries],
    courseSubject,
  );
  const isRelevant = (entry) => {
    if (subjectAnchoredEntries !== null && !subjectAnchoredEntries.has(entry)) return false;
    if (relevantTitles === null) return true;
    return relevantTitles.some(
      (title) => isCitationForTitle(entry.title, title) || isCitationForTitle(title, entry.title),
    );
  };
  if (Array.isArray(options.diagnostics)) {
    for (const book of preferredBooks.slice(0, 30)) {
      const ids = (Array.isArray(book.sourceUrls) ? book.sourceUrls : []).map(extractCatalogLinkId).filter(Boolean);
      const entry = catalogEntries.find(candidate => ids.includes(extractCatalogLinkId(candidate.link)));
      options.diagnostics.push({
        bookId: book.id,
        inLookup: ids.some(id => lookupIds.has(id)),
        inBibliography: ids.some(id => existingReferenceIds.has(id)),
        subjectEligibility: !entry || subjectAnchoredEntries === null ? "not_assessed" : subjectAnchoredEntries.has(entry) ? "eligible" : "excluded",
        topicRetrieval: !entry || relevantTitles === null ? "not_assessed" : relevantTitles.some(title => isCitationForTitle(entry.title, title) || isCitationForTitle(title, entry.title)) ? "matched" : "not_in_retrieved_titles",
      });
    }
  }

  const usedTitles = new Set();
  const isTitleUsed = (title, titles = usedTitles) => {
    const normalizedTitle = normalizeTitle(title);
    return [...titles].some(
      (used) =>
        used === normalizedTitle ||
        // Fuzzy: KOHA variant records (editions, subtitle splits) differ in
        // exact title. Containment caught the same book restoring 4x in one
        // repair.
        (used.length > 0 &&
          (used.includes(normalizedTitle.slice(0, 40)) ||
            normalizedTitle.slice(0, 40).includes(used.slice(0, 40)))),
    );
  };
  const takeFrom = (pool, want) => {
    const taken = [];
    for (const entry of pool) {
      if (taken.length >= want) break;
      if (isTitleUsed(entry.title)) continue;
      usedTitles.add(normalizeTitle(entry.title));
      // Citation lines are pre-composed by formatCatalogBooks — use them
      // verbatim; fall back to the bare title otherwise.
      taken.push(entry.citation || `${entry.title}.`);
      if (entry.bookId && entry.citation) selectedEvidence.push({ bookId: entry.bookId, renderedCitation: humanizeReferenceEntries(entry.citation).trim() });
    }
    return taken;
  };

  let selectedEvidence;
  for (const key of chunk.keys) {
    if (typeof result[key] !== "string") continue;
    selectedEvidence = [...(referenceEvidenceByKey[key] ?? [])];
    const recordSelection = entry => {
      if (entry.bookId && entry.citation) selectedEvidence.push({ bookId: entry.bookId, renderedCitation: humanizeReferenceEntries(entry.citation).trim() });
    };
    // Variables carrying template example content hold institutional entries
    // (websites, organizations, databases, tools) copied verbatim from the
    // template. Those lines are not book citations; keep them untouched and
    // repair only the book-shaped lines.
    const variableEntry = entryByName?.get(key) ?? null;
    const keepNonBookLines = Boolean(
      variableEntry?.resourceContent ? variableEntry.resourceContent === "mixed" :
        variableEntry && typeof variableEntry.exampleContent === "string" && variableEntry.exampleContent.trim().length >= 40,
    );
    // HTML-structured sections (categorized tools/books lists) are flattened
    // to one <li> per line before the book/institutional discrimination, and
    // re-grouped on assembly. Splitting on newlines alone sees a one-line
    // HTML document and the per-<li> logic never runs.
    let htmlPreserved = false;
    let sectionHtml = null;
    if ((keepNonBookLines || variableEntry?.resourceContent === "references") && /<ul|<ol|<li|<p\b|<h[1-6]/i.test(result[key])) {
      htmlPreserved = true;
      sectionHtml = result[key];
    }
    // htmlLines carry a group tag: 'H:<heading text>' for headings,
    // 'L:<text>' for bullets. Built by a tiny sequential scan of the HTML.
    let htmlLines = null;
    if (htmlPreserved) {
      htmlLines = [];
      const tokenRe = /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>|<li[^>]*>([\s\S]*?)<\/li>|<p[^>]*>([\s\S]*?)<\/p>/gi;
      let m;
      let inReferences = !/<h[1-6]\b/i.test(sectionHtml);
      while ((m = tokenRe.exec(sectionHtml)) !== null) {
        if (m[2] !== undefined) {
          const text = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          if (text) { inReferences = /^references$/i.test(text); htmlLines.push(`H:${text}`); }
        } else if (inReferences) {
          for (const line of citationLinesFromReferenceText(`<p>${m[3] ?? m[4]}</p>`)) htmlLines.push(`L:${line}`);
        } else {
          const text = (m[3] ?? m[4] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          if (text) htmlLines.push(`L:${text}`);
        }
      }
    }
    const lines = (htmlLines ?? result[key].split("\n"))
      .map((line) => (htmlLines ? line : line.trim()))
      .filter((line) => line.length > (htmlLines ? 1 : 20));
    const selectedBooks = new Set(lines.map(line => findGroundedCatalogEntry(line.replace(/^[HL]:/, ""), catalogEntries, selectedEvidence)).filter(Boolean));
    const preferredEntries = [...selectedBooks].filter(entry => preferredIds.has(extractCatalogLinkId(entry.link)) && isRelevant(entry));
    const selectedSupplements = [...selectedBooks].filter(entry => !entry.isKoha).length;
    // Preserve a model-selected list size once it contains enough books to
    // express a complete list. Coverage repair may replace entries or add
    // missing Koha books, but must not silently grow a requested 10+3 list.
    const bookLimit = requestedLimit
      ? Math.min(REFERENCE_TOTAL_ENTRIES, Math.max(requestedLimit, KOHA_MIN_CITES))
      : selectedBooks.size >= KOHA_MIN_CITES
        ? Math.min(REFERENCE_TOTAL_ENTRIES, Math.max(selectedBooks.size, KOHA_MIN_CITES + selectedSupplements))
        : REFERENCE_TOTAL_ENTRIES;
    const groundedLines = [];
    const matchedEntries = new Set();
    let droppedOffTopic = 0;
    let normalizedMetadata = 0;
    let droppedDuplicates = 0;
    for (const rawLine of lines) {
      const isHeading = htmlPreserved && rawLine.startsWith("H:");
      const line = htmlPreserved ? rawLine.replace(/^[HL]:/, "") : rawLine;
      if (isHeading) {
        // Flip the group context for the assembly pass.
        if (keepNonBookLines) groundedLines.push(/^reference/i.test(line.trim()) ? "H:References" : "H:Tools");
        continue;
      }
      if (keepNonBookLines && !isBookCitationLine(line)) {
        groundedLines.push(line);
        continue;
      }
      // Fused bullet: tool text followed by a book citation in one line.
      // The citation starts at the sentence holding the first year token
      // (the author-year pair); the split is approximate. The leading text
      // stays as the tool bullet; the citation half is replaced by the
      // catalog line when grounded.
      if (keepNonBookLines) {
        const yearMatch = line.match(/\b(?:19|20)\d{2}\b|\(unknown year\)/);
        if (yearMatch && yearMatch.index > 20 && line.includes("biblionumber=")) {
          const words = line.slice(0, yearMatch.index).trim().split(/\s+/);
          if (words.length >= 5) {
            const authorStart = Math.max(0, words.length - 3);
            let toolText = words.slice(0, authorStart).join(" ").replace(/[.,]+$/, "") + ".";
            let citationText = words.slice(authorStart).join(" ") + " " + line.slice(yearMatch.index).trim();
            // Trim leading tool words from the citation: the true citation
            // starts at the author-year span. Walk the citation head back to
            // the last sentence start before the year that still has <= 12
            // words (an author list), so 'modules et al.' style glue drops.
            const yearInCitation = citationText.search(/\b(?:19|20)\d{2}\b|\(unknown year\)/);
            if (yearInCitation > 0) {
              const beforeYearC = citationText.slice(0, yearInCitation).trim();
              const headParts = beforeYearC.split(/(?<=[.]\s)/);
              const lastSentence = headParts.filter(Boolean).pop() ?? "";
              const lastWords = lastSentence.split(/\s+/);
              if (lastWords.length <= 12) {
                // Tool bullet keeps its role phrase: cut at the last role
                // preposition so 'LeOnS as the campus LMS for' stays whole
                // instead of truncating mid-phrase.
                const prepositionRe = /\b(?:for|with|using|via|through)\b/i;
                let cutWords = words.slice(0, Math.max(0, authorStart - lastWords.length));
                const joined = cutWords.join(" ");
                const prepMatch = joined.match(prepositionRe);
                if (prepMatch) {
                  const afterPrep = joined.slice(prepMatch.index + prepMatch[0].length).trim();
                  if (afterPrep.length >= 6) {
                    cutWords = joined.slice(0, prepMatch.index + prepMatch[0].length).split(/\s+/);
                  }
                }
                toolText = (cutWords.join(" ").replace(/[.,]+$/, "") + ".") || toolText;
                citationText = lastSentence + " " + citationText.slice(yearInCitation);
              }
            }
            // Template-entry restore inside the split: when the original
            // line matches a template exampleContent line, push the FULL
            // template line as the tool bullet — the citation half is
            // dropped (the catalog copy in References covers the book).
            const preLines = String(variableEntry?.exampleContent ?? "").split("\n").map((l) => l.replace(/^[•\-*\s]+/, "").trim()).filter((l) => l.length >= 12);
            const templateLine = preLines.find((l) => l.slice(0, 24) === line.slice(0, 24));
            if (templateLine) {
              groundedLines.push(templateLine);
              // The moved citation is normalized to its catalog entry when
              // one matches (title match), so References gets the clean
              // citation; unmatchable moves are dropped as unverifiable.
              const movedEntry = findGroundedCatalogEntry(citationText, catalogEntries);
              if (movedEntry && isRelevant(movedEntry)) {
                groundedLines.push(`BOOK_LINE::${movedEntry.citation || citationText}`);
                matchedEntries.add(movedEntry);
                recordSelection(movedEntry);
                usedTitles.add(normalizeTitle(movedEntry.title));
              }
              continue;
            }
            if (toolText.length >= 12 && isBookCitationLine(citationText)) {
              groundedLines.push(toolText);
              const movedEntry = findGroundedCatalogEntry(citationText, catalogEntries);
              if (movedEntry && isRelevant(movedEntry)) {
                groundedLines.push(`BOOK_LINE::${movedEntry.citation || citationText}`);
                matchedEntries.add(movedEntry);
                recordSelection(movedEntry);
                usedTitles.add(normalizeTitle(movedEntry.title));
              }
              continue;
            }
          }
        }
      }
      const groundedEntry = findGroundedCatalogEntry(line, catalogEntries, selectedEvidence);
      // Grounded but off-topic (real book, wrong field) counts as unverifiable
      // for this course — dropping it beats shipping a poisoned reference list.
      if (!groundedEntry) continue;
      if (!isRelevant(groundedEntry)) {
        droppedOffTopic += 1;
        continue;
      }
      if (preferredEntries.some(entry => (!preferredIds.has(extractCatalogLinkId(groundedEntry.link)) || (preferredCitationIds.has(extractCatalogLinkId(entry.link)) && !preferredCitationIds.has(extractCatalogLinkId(groundedEntry.link)))) && isTitleUsed(groundedEntry.title, new Set([normalizeTitle(entry.title)])))) {
        droppedDuplicates += 1;
        continue;
      }
      // One line per book. The model repeats books with title or edition
      // variations; QA measured the same title kept 5 times when dedup only
      // covered the restore pool. matchedEntries is the dedup set.
      const groundedId = extractCatalogLinkId(groundedEntry.link);
      const samePreferredBook = preferredCitationIds.has(groundedId) && [...matchedEntries].some(entry => {
        const id = extractCatalogLinkId(entry.link);
        return preferredCitationIds.has(id) && preferredBookByCitationId.has(id) && preferredBookByCitationId.get(id) === preferredBookByCitationId.get(groundedId);
      });
      if (matchedEntries.has(groundedEntry) || (isTitleUsed(groundedEntry.title) && !samePreferredBook)) {
        droppedDuplicates += 1;
        continue;
      }
      // Replace the model line with the catalog citation.
      // A grounded title does not verify surrounding metadata.
      // QA-measured: incorrect year, invented edition, and fake publisher
      // shipped unchanged with a real title.
      // Database fields form the catalog citation.
      groundedLines.push(htmlPreserved ? `BOOK_LINE::${groundedEntry.citation || line}` : groundedEntry.citation || line);
      if (groundedEntry.citation) normalizedMetadata += 1;
      matchedEntries.add(groundedEntry);
      recordSelection(groundedEntry);
      usedTitles.add(normalizeTitle(groundedEntry.title));
    }
    const kohaKept = new Set([...matchedEntries].filter(entry => entry.isKoha).map(entry => normalizeTitle(entry.title))).size;
    const kept = groundedLines.length;
    // Coverage-critical slots: one topic-driven book per uncovered topic is
    // GUARANTEED into the list ahead of all count arithmetic. WHY: plain
    // kohaNeeded arithmetic (floor minus kept) squeezed topic entries out —
    // with 6 grounded lines only 4 pool slots opened, and the DB-topic book
    // (deep in the pool array) never made the cut despite the verifier
    // flagging it (measured: "Data Management" stayed uncovered while its
    // 0.73-similarity book sat unused in the pool).
    const guaranteedTopicEntries = pickGuaranteedTopicEntries(topicEntries.filter(entry => isRelevant(entry) && !isTitleUsed(entry.title)));
    // Fill: guaranteed topic books first, then remaining KOHA entries until
    // the >=10 campus rule is met, supplementary toward ~15 total.
    const kohaNeeded = Math.max(0, KOHA_MIN_CITES - kohaKept);
    // KOHA floor visibility: when the pool cannot reach the school's >= 10
    // campus rule, say so — the instructor must see a catalog limitation,
    // not a short list with no explanation (QA finding: 7 shipped silently).
    const kohaPool = [];
    const poolTitles = new Set(usedTitles);
    // Count the same distinct books that takeFrom can actually restore.
    // Variant catalog records must not make backfill appear unnecessary.
    const addKohaEntries = entries => {
      for (const entry of entries) {
        if (!entryAllowed(entry)) continue;
        if (isTitleUsed(entry.title, poolTitles)) continue;
        poolTitles.add(normalizeTitle(entry.title));
        kohaPool.push(entry);
      }
    };
    addKohaEntries([
      ...topicEntries.filter(isRelevant),
      ...catalogEntries.filter((entry) => entry.isKoha && isRelevant(entry)),
    ]);

    // Database backfill: when tool calls did not gather enough unique campus books,
    // query the catalog directly using the course subject embedding to satisfy the >=10 floor.
    if (!options.deferDiscovery && courseSubject && (!policy || policy.allowedSourceTags.includes(KOHA_TAG)) && (kohaKept + kohaPool.length) < KOHA_MIN_CITES) {
      try {
        // Title and description retrieve different holdings. A single mixed
        // embedding missed eligible campus books and left the ten-book floor short.
        const searches = await Promise.all(buildSubjectAuthorityLines(courseSubject).map(async text =>
          findBooksByVectorSimilarity(await embedOne(text), {
            limit: 100,
            minSimilarity: 0.28,
            sourceTag: KOHA_TAG,
          }),
        ));
        const dbMatches = [...new Map(searches.flat().map(book => [book.id, book])).values()];
        if (dbMatches.length > 0) {
          const bookIds = dbMatches.map((b) => b.id).filter(Boolean);
          const books = await selectRelevantCatalogBooks((await fetchBooksInIdsOrder(bookIds)).filter(book => bookMeetsCitationPolicy(book, policy)), courseSubject);
          for (const book of books) {
            const { title, authors } = splitTitleAuthors(book);
            const url = Array.isArray(book.sourceUrls) ? book.sourceUrls.find(Boolean) : undefined;
            const citation = buildCitationLine({
              authors,
              publisher: book.publisher,
              year: book.publishYear,
              title,
              url,
            });
            addKohaEntries([{
              bookId: book.id,
              sourceTags: book.sourceTags,
              title,
              citation,
              link: url ?? null,
              isKoha: true,
              year: book.publishYear ?? null,
            }]);
          }
        }
      } catch (err) {
        if (err.reasonCode === "REFERENCE_RELEVANCE_UNAVAILABLE") throw err;
        console.warn(`[ai/references] fallback KOHA database fetch failed:`, err?.message);
      }
    }

    // Recency order for the restore fill: the school prefers newer editions,
    // so among equally-eligible campus books the newer year restores first.
    // Null years (backfill pending) sink below dated ones, never above.
    kohaPool.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    if (kohaKept + Math.min(kohaNeeded, kohaPool.length) < KOHA_MIN_CITES) {
      if (!options.deferDiscovery && (courseSubject?.title || courseSubject?.description)) {
        const error = new AppError(`Only ${kohaKept + kohaPool.length} eligible CSPC Koha books were found for this course; at least ${KOHA_MIN_CITES} are required. Expand the catalog's relevant holdings or retry reference generation. Supplementary sources cannot replace the campus minimum. Your saved references have not changed.`, 422);
        error.reasonCode = "REFERENCE_MINIMUM_NOT_MET";
        throw error;
      }
    }
    // Total fill target: 15-entry list — but the KOHA >= 10 floor is the
    // school requirement and wins over the cap when they collide (QA finding:
    // with many kept lines, totalNeeded shrank BELOW kohaNeeded and the
    // campus books lost slots to the cap).
    // Mixed sections include headings and tools in groundedLines; only books
    // consume the bibliography's capacity.
    const totalNeeded = Math.max(REFERENCE_TOTAL_ENTRIES - matchedEntries.size, kohaNeeded, Math.min(guaranteedTopicEntries.length, bookLimit));
    const supplementaryPool = catalogEntries.filter((entry) => !entry.isKoha && isRelevant(entry));
    const restoredRawLines = [
      ...takeFrom(guaranteedTopicEntries, guaranteedTopicEntries.length),
      ...takeFrom(kohaPool, kohaNeeded),
      ...takeFrom(supplementaryPool, Math.max(0, totalNeeded - kohaNeeded)),
      // KOHA pool short of the floor (thin campus coverage): fill from supp.
      ...takeFrom(supplementaryPool, kohaNeeded),
    ].slice(0, totalNeeded);
    const restoredLines = htmlPreserved
      ? restoredRawLines.map((line) => `BOOK_LINE::${line}`)
      : restoredRawLines;
    if (kept === 0 && restoredLines.length === 0) {
      // Nothing on-topic is verifiable: with a relevance floor in force the
      // honest outcome is an EMPTY section. Without plan topics (legacy
      // callers), keep the first output untouched.
      if (relevantTitles !== null || droppedOffTopic > 0) {
        if (droppedOffTopic > 0) {
          console.warn(`[ai/references] repair dropped ${droppedOffTopic} grounded-but-off-topic lines`);
        }
        result[key] = "";
        return { kept: 0, restored: 0, cleared: true };
      }
      continue;
    }
    if (normalizedMetadata > 0 || droppedDuplicates > 0) {
      console.warn(
        `[ai/references] repair normalized ${normalizedMetadata} lines to catalog citations, removed ${droppedDuplicates} duplicate lines`,
      );
    }
    // Apply the limit only after reserving the Koha minimum. Truncating
    // grounded lines here can discard campus books behind supplementary ones.
    // HTML-preserved sections reassemble with their group structure: tool
    // bullets under their original heading, book lines under a References
    // heading. Flat sections keep the flat join.
    if (htmlPreserved) {
      const toolLines = [];
      const bookLines = [];
      let currentIsTools = keepNonBookLines && /<h[1-6]\b/i.test(sectionHtml);
      for (const line of [...groundedLines, ...restoredLines]) {
        if (/^H:/.test(line)) { currentIsTools = !/^H:References$/i.test(line); continue; }
        if (line.startsWith("BOOK_LINE::")) bookLines.push(line.slice("BOOK_LINE::".length));
        else if (currentIsTools) toolLines.push(line);
        // Under References, non-book lines are placeholder sentences
        // ("will be finalized...") — the restored catalog lines replace
        // them, so drop the text.
        continue;
      }
      // Tool bullets are TOOL NAMES ONLY. Strip fused citations and
      // description tails: any bullet carrying a catalog link is a book that
      // slipped into the Tools group — move it. Any 'as the ... for ...'
      // role sentence is truncated to the tool name.
      const exampleContentText = String(variableEntry?.exampleContent ?? "");
      const cleanedToolLines = [];
      const exampleLines = String(variableEntry?.exampleContent ?? "").split("\n").map((l) => l.replace(/^[•\-*\s]+/, "").trim()).filter((l) => l.length >= 12);
      for (const line of toolLines) {
        // Template-entry restore first: when the bullet matches the start of
        // a template exampleContent line, the model glued a citation onto an
        // institutional entry. Restore the full template line and trust it.
        const matchLine = exampleLines.find((l) => l.slice(0, 24) === line.slice(0, 24));
        if (matchLine) {
          cleanedToolLines.push(matchLine);
          continue;
        }
        const soupLeak = line.length >= 60 && exampleContentText.includes(line.replace(/\s+/g, " ").slice(0, 60));
        // Author-list pattern: several ', Word' pairs typical of MARC soup,
        // or a glued 'da.References' style fragment.
        const authorListLeak = (line.match(/,\s+[A-Z][a-z]+/g) ?? []).length >= 3 || /\.[A-Z][a-z]+\.[A-Z]/.test(line);
        if (/biblionumber=\d+|doi\.org/i.test(line) || isBookCitationLine(line) || soupLeak || authorListLeak) {
          // The soup variant of a book already cited (link present) is
          // dropped: the grounded catalog copy in References covers it.
          // Ungrounded soup without any link is dropped too — it is the
          // fused remnant of a citation whose catalog copy exists or whose
          // entry cannot be verified.
          continue;
        }
        // Role sentences truncate to the tool name at the first role
        // preposition.
        const roleCut = line.match(/^(.{2,60}?)\s+(?:as|for|with|via|through|to)\s+.*$/i);
        let candidate = roleCut ? roleCut[1].replace(/\s*(?:as|for|with|via|through)$/i, "").replace(/[.,]+$/, "") : line;
        // Fused remnant: the model glued a citation fragment onto a tool
        // label. Anything still carrying a year marker is not a tool.
        if (/\b(?:19|20)\d{2}\b|\(unknown year\)/i.test(candidate)) continue;
        cleanedToolLines.push(candidate);
      }
      const toolsHtml = cleanedToolLines.length > 0
        ? `<h4>Tools</h4><ul>${cleanedToolLines.map((l) => `<li>${l}</li>`).join("")}</ul>`
        : "";
      // Reserve the campus minimum before applying the total limit so an
      // added coverage citation cannot squeeze a required Koha book out.
      const limitedBookLines = limitCatalogCitations([...restoredRawLines, ...bookLines], [...catalogEntries, ...kohaPool], bookLimit, campusMinimum, preferredIds, selectedEvidence);
      const booksHtml = limitedBookLines.length > 0
        ? `${variableEntry?.resourceContent === "references" ? "" : "<h4>References</h4>"}<ul>${limitedBookLines.map((l) => `<li>${humanizeReferenceEntries(l)}</li>`).join("")}</ul>`
        : "";
      result[key] = [toolsHtml, booksHtml].filter(Boolean).join("");
      referenceEvidenceByKey[key] = selectedEvidence.filter(item => citationLinesFromReferenceText(result[key]).some(line => humanizeReferenceEntries(line).trim() === item.renderedCitation));
      return { kept: groundedLines.length, restored: restoredLines.length };
    }
    result[key] = limitCatalogCitations([...restoredLines, ...groundedLines], [...catalogEntries, ...kohaPool], bookLimit, campusMinimum, preferredIds, selectedEvidence).join("\n");
    referenceEvidenceByKey[key] = selectedEvidence.filter(item => citationLinesFromReferenceText(result[key]).some(line => humanizeReferenceEntries(line).trim() === item.renderedCitation));
    return { kept: groundedLines.length, restored: restoredLines.length };
  }
  return null;
}

module.exports = {
  fetchBooksInIdsOrder,
  findSubjectAnchoredEntries,
  repairReferencesFromCatalog,
  resolveRefIdSelection,
  limitCatalogCitations,
};
