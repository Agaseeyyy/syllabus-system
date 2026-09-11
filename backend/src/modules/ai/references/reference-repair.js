"use strict";

// Deterministic repair when model fabrication persists after retries.
// Keep only citation lines that match tool results.
// Fill the remaining required entries with verified catalog books (KOHA first, then supplementary).
// Real catalog records replace unverified model output.
//
// The restore pool is topic-driven:
// The repair queries the chunk store for each uncovered topic and restores matching books.
// Raw tool results backfill remaining positions only when they match plan topics.
// This prevents unrelated catalog titles from entering the final reference list.

const {
  KOHA_TAG,
  KOHA_MIN_CITES,
  REFERENCE_TOTAL_ENTRIES,
  TOPIC_MATCH_LIMIT,
  TOPIC_MATCH_MIN_SIMILARITY,
} = require("./constants");
const {
  normalizeTitle,
  isCitationForTitle,
  extractCatalogLinkId,
  parseCatalogEntries,
} = require("./citation-matching");
const { isBookCitationLine } = require("./reference-verification");
const { humanizeReferenceEntries } = require("./reference-humanizer");

// Resolve [RefId:XXX] selection bullets into full catalog citations.
// The model picks books by RefId (stable KOHA link ids); this function
// replaces each bullet with that book's humanized citation from the parsed
// catalog entries. Selection flow makes transcription errors structurally
// impossible: the model outputs only ids, the code writes the text.
// Returns the resolved HTML string, or null when the text carries no
// selection bullets.
function resolveRefIdSelection(referenceText, catalogEntries) {
  const text = String(referenceText ?? "");
  if (!/\[RefId:[^\]]+\]/i.test(text)) return null;
  const entryByRefId = new Map();
  for (const entry of catalogEntries) {
    if (entry.refId) entryByRefId.set(String(entry.refId).toUpperCase(), entry);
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

// Subject floor for catalog entries.
// Drop a book when its title does not anchor to the course subject (title or description),
// even if its content matches a plan topic.
// Content matching alone allows adjacent-domain books to enter results.
// For example, "Introduction to Nursing Informatics" shares IT vocabulary with an IT course.
// Measured: the wrong-books test shipped 5 nursing titles through the section-path repair
// because every title matched computing content.
// Comparing titles against course text prevents false positives.
// A course's own books anchor titles to that course
// (measured bands: 0.27-0.66 for in-course books versus 0.02-0.24 for wrong-domain books).
const SUBJECT_TITLE_ANCHOR_MIN_SIMILARITY = 0.20;

function cosine(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Find unique titles that anchor to the course subject.
// Compute this set once per repair.
// Titles absent from this set are off-course for this syllabus.
async function findSubjectAnchoredTitles(titles, courseSubject) {
  if (!courseSubject?.title && !courseSubject?.description) return null; // no subject data: filter disabled
  const authorityLines = [];
  if (courseSubject?.title || courseSubject?.code) {
    authorityLines.push([courseSubject.title, courseSubject.code].filter(Boolean).join(" — "));
  }
  if (courseSubject?.description) authorityLines.push(String(courseSubject.description).slice(0, 1500));
  const unique = [...new Set(titles.filter(Boolean))];
  if (unique.length === 0) return null;
  try {
    const [authorityVectors, titleVectors] = await Promise.all([
      Promise.all(authorityLines.map((line) => embedOne(line))),
      Promise.all(unique.map((title) => embedOne(String(title).slice(0, 200)))),
    ]);
    const anchored = new Set(
      unique.filter((_, index) =>
        Math.max(...authorityVectors.map((av) => cosine(titleVectors[index], av))) >=
        SUBJECT_TITLE_ANCHOR_MIN_SIMILARITY,
      ),
    );
    const rejected = unique.length - anchored.size;
    if (rejected > 0) {
      console.warn(`[ai/references] subject floor dropped ${rejected} catalog title(s) off the course subject: ${unique.filter((t) => !anchored.has(t)).slice(0, 3).join("; ").slice(0, 160)}`);
    }
    return anchored;
  } catch (_) {
    return null; // subject floor must never block the repair on its own failure
  }
}

// Books whose content matches the uncovered topics, as catalog entries in
// the same shape parseCatalogEntries produces (citation lines composed here
// — the model never saw these, so no pre-composed Citation text exists).
// Each entry is tagged with the topic it grounds; ordered so topic 1's
// books come first. One entry per topic is guaranteed into the final list
// by the repair regardless of count arithmetic.
async function findTopicDrivenEntries(uncoveredTopics) {
  const entries = [];
  const seenIds = new Set();
  for (const topic of uncoveredTopics ?? []) {
    const topicMatches = [];
    try {
      const matches = await searchChunks(topic, {
        limit: TOPIC_MATCH_LIMIT,
        minSimilarity: TOPIC_MATCH_MIN_SIMILARITY,
        sourceTag: KOHA_TAG,
      });
      const bookIds = matches.map((match) => match.bookId).filter(Boolean);
      if (bookIds.length === 0) continue;
      const books = await prisma.book.findMany({
        where: { id: { in: bookIds } },
        include: { authors: true },
      });
      const orderById = new Map(bookIds.map((id, index) => [id, index]));
      books.sort((a, b) => (orderById.get(a.id) ?? 0) - (orderById.get(b.id) ?? 0));
      for (const book of books) {
        if (seenIds.has(book.id)) continue;
        seenIds.add(book.id);
        // KOHA titles include the statement of responsibility ("Title / Author Name").
        // This MARC field is authoritative.
        // Prefer the statement of responsibility over the relational table author records.
        // Strip the author suffix from the title to prevent duplicate author display.
        const sorMatch = /\s+\/\s+(.+)$/.exec(book.title ?? "");
        const title = sorMatch ? book.title.slice(0, sorMatch.index) : book.title;
        const authors = sorMatch
          ? sorMatch[1].trim()
          : (book.authors ?? []).map((author) => author?.name ?? author).filter(Boolean).join(", ");
        const url = Array.isArray(book.sourceUrls) ? book.sourceUrls.find(Boolean) : undefined;
        const citation = [
          authors || book.publisher || "(no author)",
          book.publishYear ?? "(unknown year)",
          title,
          book.publisher ?? "",
          url ?? "",
        ]
          .filter((part) => part !== "")
          .join(". ")
          .replace(/\.\./g, ".")
          .replace(/[.,;:]+$/, "")
          .concat(".");
        topicMatches.push({ title, citation, link: url ?? null, isKoha: true, topic });
      }
    } catch (err) {
      console.warn(`[ai/references] topic-driven repair search failed for "${topic}":`, err?.message);
    }
    entries.push(...topicMatches);
  }
  return entries;
}

// Find catalog titles whose content matches at least one plan topic.
// This forms the relevance floor for kept lines and restored tool entries.
// Catalog searches can occasionally return unrelated books from other domains.
// This filter excludes off-topic titles from the restored set.
async function findRelevantCatalogTitles(planTopics) {
  const titles = [];
  for (const topicEntry of planTopics ?? []) {
    // collectPlanTopics entries carry { text, rowType }; plain strings are
    // older callers — same shape handling as the verifier's findUncoveredTopics.
    const topicText = typeof topicEntry === "string" ? topicEntry : topicEntry?.text;
    if (!topicText) continue;
    try {
      const matches = await searchChunks(topicText, {
        limit: TOPIC_MATCH_LIMIT,
        minSimilarity: TOPIC_MATCH_MIN_SIMILARITY,
      });
      titles.push(...matches.map((match) => match.bookTitle).filter(Boolean));
    } catch (_) {}
  }
  return titles;
}

// First entry per uncovered topic — these are guaranteed into the repaired
// list ahead of all count arithmetic.
function pickGuaranteedTopicEntries(topicEntries) {
  const picked = [];
  const seenTopics = new Set();
  for (const entry of topicEntries) {
    if (seenTopics.has(entry.topic)) continue;
    seenTopics.add(entry.topic);
    picked.push(entry);
  }
  return picked;
}

// Catalog entry a citation line grounds in — exact link first, then title
// containment. Null when the line grounds in nothing.
function findGroundedCatalogEntry(line, catalogEntries) {
  const linkId = extractCatalogLinkId(line);
  if (linkId) {
    const byLink = catalogEntries.find(
      (entry) => entry.link && extractCatalogLinkId(entry.link) === linkId,
    );
    if (byLink) return byLink;
  }
  return (
    catalogEntries.find((entry) => isCitationForTitle(line, entry.title)) ?? null
  );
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
async function repairReferencesFromCatalog(chunk, result, toolTexts, uncoveredTopics = [], planTopics = null, courseSubject = null, entryByName = null) {
  const catalogEntries = parseCatalogEntries(toolTexts);
  // Selection flow: [RefId:...] bullets resolve to full catalog citations
  // before any verification or repair logic runs.
  for (const key of chunk.keys ?? []) {
    if (typeof result[key] !== "string") continue;
    const resolvedSelection = resolveRefIdSelection(result[key], catalogEntries);
    if (resolvedSelection !== null) {
      result[key] = resolvedSelection;
      console.warn(`[ai/references] selection flow (${key}): RefId bullets resolved to catalog citations`);
    }
  }
  const topicEntries = uncoveredTopics.length > 0 ? await findTopicDrivenEntries(uncoveredTopics) : [];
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
    Array.isArray(planTopics) && planTopics.length > 0 && catalogEntries.length > 0
      ? await findRelevantCatalogTitles(planTopics)
      : null;
  // Subject floor: anchor catalog titles (tool and topic-driven entries)
  // to the course subject.
  // Set to null when disabled, such as when subject data is missing
  // or the anchor check fails.
  // Never stop the repair pipeline if this check fails.
  const subjectAnchoredTitles = await findSubjectAnchoredTitles(
    [...catalogEntries.map((entry) => entry.title), ...topicEntries.map((entry) => entry.title)],
    courseSubject,
  );
  const isRelevant = (entry) => {
    if (subjectAnchoredTitles !== null && !subjectAnchoredTitles.has(entry.title)) return false;
    if (relevantTitles === null) return true;
    return relevantTitles.some(
      (title) => isCitationForTitle(entry.title, title) || isCitationForTitle(title, entry.title),
    );
  };

  const usedTitles = new Set();
  const isTitleUsed = (title) => {
    const normalizedTitle = normalizeTitle(title);
    return [...usedTitles].some(
      (used) =>
        used === normalizedTitle ||
        // Fuzzy: KOHA carries variant records (editions, subtitle splits)
        // whose exact titles differ — containment catches "Pratt, Adamski…"
        // duplicating an already-used "Concepts of database management"
        // variant (observed: same book restored 4× in one repair).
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
    }
    return taken;
  };

  for (const key of chunk.keys) {
    if (typeof result[key] !== "string") continue;
    // Variables carrying template example content hold institutional entries
    // (websites, organizations, databases, tools) copied verbatim from the
    // template. Those lines are not book citations; keep them untouched and
    // repair only the book-shaped lines.
    const variableEntry = entryByName?.get(key) ?? null;
    const keepNonBookLines = Boolean(
      variableEntry && typeof variableEntry.exampleContent === "string" && variableEntry.exampleContent.trim().length >= 40,
    );
    // HTML-structured sections (categorized tools/books lists) are flattened
    // to one <li> per line before the book/institutional discrimination, and
    // re-grouped on assembly. Splitting on newlines alone sees a one-line
    // HTML document and the per-<li> logic never runs.
    let htmlPreserved = false;
    let sectionHtml = null;
    if (keepNonBookLines && /<ul|<ol|<li|<h[1-6]/i.test(result[key])) {
      htmlPreserved = true;
      sectionHtml = result[key];
    }
    // htmlLines carry a group tag: 'H:<heading text>' for headings,
    // 'L:<text>' for bullets. Built by a tiny sequential scan of the HTML.
    let htmlLines = null;
    if (htmlPreserved) {
      htmlLines = [];
      const tokenRe = /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>|<li[^>]*>([\s\S]*?)<\/li>/gi;
      let m;
      while ((m = tokenRe.exec(sectionHtml)) !== null) {
        if (m[2] !== undefined) {
          const text = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          if (text) htmlLines.push(`H:${text}`);
        } else {
          const text = m[3].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          if (text) htmlLines.push(`L:${text}`);
        }
      }
    }
    const lines = (htmlLines ?? result[key].split("\n"))
      .map((line) => (htmlLines ? line : line.trim()))
      .filter((line) => line.length > (htmlLines ? 1 : 20));
    const groundedLines = [];
    const matchedEntries = new Set();
    let droppedOffTopic = 0;
    let normalizedMetadata = 0;
    let droppedDuplicates = 0;
    let movedBookLines = 0;
    let keptToolLines = 0;
    for (const rawLine of lines) {
      const isHeading = htmlPreserved && rawLine.startsWith("H:");
      const line = htmlPreserved ? rawLine.replace(/^[HL]:/, "") : rawLine;
      if (isHeading) {
        // Flip the group context for the assembly pass.
        groundedLines.push(/^reference/i.test(line.trim()) ? "H:References" : "H:Tools");
        continue;
      }
      if (keepNonBookLines && !isBookCitationLine(line)) {
        groundedLines.push(line);
        keptToolLines += 1;
        continue;
      }
      // Fused bullet: tool text followed by a book citation in one line.
      // The citation starts at the sentence holding the first year token
      // (the author-year pair). The leading text stays as the tool bullet.
      if (keepNonBookLines) {
        // Fused bullet: tool text followed by a book citation. The citation
        // starts a few words before the first year (the author-year pair).
        // The leading words stay as the tool bullet. The split is
        // approximate; the citation half is replaced by the catalog line
        // when grounded.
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
            const headWords = citationText.split(/\s+/);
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
              keptToolLines += 1;
              // The moved citation is normalized to its catalog entry when
              // one matches (title match), so References gets the clean
              // citation; unmatchable moves are dropped as unverifiable.
              const movedEntry = findGroundedCatalogEntry(citationText, catalogEntries);
              if (movedEntry) {
                groundedLines.push(`BOOK_LINE::${movedEntry.citation || citationText}`);
                matchedEntries.add(movedEntry);
                usedTitles.add(normalizeTitle(movedEntry.title));
                movedBookLines += 1;
              }
              continue;
            }
            if (toolText.length >= 12 && isBookCitationLine(citationText)) {
              groundedLines.push(toolText);
              keptToolLines += 1;
              groundedLines.push(`BOOK_LINE::${citationText}`);
              movedBookLines += 1;
              continue;
            }
          }
        }
      }
      const groundedEntry = findGroundedCatalogEntry(line, catalogEntries);
      // Grounded but off-topic (real book, wrong field) counts as unverifiable
      // for this course — dropping it beats shipping a poisoned reference list.
      if (!groundedEntry) continue;
      if (!isRelevant(groundedEntry)) {
        droppedOffTopic += 1;
        continue;
      }
      // Keep only one line per book.
      // The model can repeat a book with title or edition variations.
      // QA-measured: the same title was kept 5 times without checks
      // because deduplication protected only the restoration pool.
      // Matched entries also serve as the deduplication set.
      if (matchedEntries.has(groundedEntry)) {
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
      usedTitles.add(normalizeTitle(groundedEntry.title));
    }
    const kohaKept = catalogEntries.filter((entry) => matchedEntries.has(entry) && entry.isKoha).length;
    const kept = groundedLines.length;
    // Coverage-critical slots: one topic-driven book per uncovered topic is
    // GUARANTEED into the list ahead of all count arithmetic. WHY: plain
    // kohaNeeded arithmetic (floor minus kept) squeezed topic entries out —
    // with 6 grounded lines only 4 pool slots opened, and the DB-topic book
    // (deep in the pool array) never made the cut despite the verifier
    // flagging it (measured: "Data Management" stayed uncovered while its
    // 0.73-similarity book sat unused in the pool).
    const guaranteedTopicEntries = pickGuaranteedTopicEntries(topicEntries);
    // Fill: guaranteed topic books first, then remaining KOHA entries until
    // the >=10 campus rule is met, supplementary toward ~15 total.
    const kohaNeeded = Math.max(0, KOHA_MIN_CITES - kohaKept);
    // KOHA floor visibility: when the pool cannot reach the school's >= 10
    // campus rule, say so — the instructor must see a catalog limitation,
    // not a short list with no explanation (QA finding: 7 shipped silently).
    const kohaPool = [
      ...topicEntries,
      ...catalogEntries.filter((entry) => entry.isKoha && isRelevant(entry)),
    ];

    let kohaPoolUnique = kohaPool.filter(
      (entry, i) => kohaPool.findIndex((e) => e.title === entry.title) === i,
    ).length;

    // Database backfill: when tool calls did not gather enough unique campus books,
    // query the catalog directly using the course subject embedding to satisfy the >=10 floor.
    if (courseSubject && (kohaKept + kohaPoolUnique) < KOHA_MIN_CITES) {
      try {
        const subjectText = [courseSubject.title, courseSubject.code, courseSubject.description]
          .filter(Boolean)
          .join(" ")
          .slice(0, 1000);
        const subjectVec = await embedOne(subjectText);
        const dbMatches = await findBooksByVectorSimilarity(subjectVec, {
          limit: 25,
          minSimilarity: 0.28,
          sourceTag: KOHA_TAG,
        });
        if (dbMatches.length > 0) {
          const bookIds = dbMatches.map((b) => b.id).filter(Boolean);
          const books = await prisma.book.findMany({
            where: { id: { in: bookIds } },
            include: { authors: true },
          });
          const orderById = new Map(bookIds.map((id, index) => [id, index]));
          books.sort((a, b) => (orderById.get(a.id) ?? 0) - (orderById.get(b.id) ?? 0));
          for (const book of books) {
            const sorMatch = /\s+\/\s+(.+)$/.exec(book.title ?? "");
            const title = sorMatch ? book.title.slice(0, sorMatch.index) : book.title;
            if (isTitleUsed(title) || kohaPool.some((e) => e.title === title)) continue;
            const authors = sorMatch
              ? sorMatch[1].trim()
              : (book.authors ?? []).map((a) => a?.name ?? a).filter(Boolean).join(", ");
            const url = Array.isArray(book.sourceUrls) ? book.sourceUrls.find(Boolean) : undefined;
            const citation = [
              authors || book.publisher || "(no author)",
              book.publishYear ?? "(unknown year)",
              title,
              book.publisher ?? "",
              url ?? "",
            ]
              .filter((part) => part !== "")
              .join(". ")
              .replace(/\.\./g, ".")
              .replace(/[.,;:]+$/, "")
              .concat(".");
            kohaPool.push({
              title,
              citation,
              link: url ?? null,
              isKoha: true,
              year: book.publishYear ?? null,
            });
          }
          kohaPoolUnique = kohaPool.filter(
            (entry, i) => kohaPool.findIndex((e) => e.title === entry.title) === i,
          ).length;
        }
      } catch (err) {
        console.warn(`[ai/references] fallback KOHA database fetch failed:`, err?.message);
      }
    }

    // Recency order for the restore fill: the school prefers newer editions,
    // so among equally-eligible campus books the newer year restores first.
    // Null years (backfill pending) sink below dated ones, never above.
    kohaPool.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    if (kohaKept + Math.min(kohaNeeded, kohaPoolUnique) < KOHA_MIN_CITES) {
      console.warn(
        `[ai/references] KOHA floor unreachable: ${kohaKept} kept + ${kohaPoolUnique} pool candidates < ${KOHA_MIN_CITES} (thin campus coverage for this course)`,
      );
    }
    // Total fill target: 15-entry list — but the KOHA >= 10 floor is the
    // school requirement and wins over the cap when they collide (QA finding:
    // with many kept lines, totalNeeded shrank BELOW kohaNeeded and the
    // campus books lost slots to the cap).
    const totalNeeded = Math.max(REFERENCE_TOTAL_ENTRIES - kept, kohaNeeded);
    let supplementaryPool = catalogEntries.filter((entry) => !entry.isKoha && isRelevant(entry));
    let kohaPoolForFill = kohaPool;
    // Thin-pool fallback: when the relevance floor empties both pools, fall
    // back to the unfiltered catalog so the References group still fills
    // (the suggested-references section is a general list; per-topic
    // grounding lives in the weekly plan).
    const kohaPoolBeforeFallback = catalogEntries.filter((entry) => entry.isKoha);
    if (kohaPool.length === 0 && supplementaryPool.length === 0 && kohaPoolBeforeFallback.length > 0) {
      console.warn('[ai/references] relevance floor emptied the restore pools; falling back to the unfiltered campus pool');
      kohaPoolForFill = kohaPoolBeforeFallback;
      supplementaryPool = catalogEntries.filter((entry) => !entry.isKoha);
    }
    const restoredRawLines = [
      ...takeFrom(guaranteedTopicEntries, guaranteedTopicEntries.length),
      ...takeFrom(kohaPoolForFill, kohaNeeded),
      ...takeFrom(supplementaryPool, Math.max(0, totalNeeded - kohaNeeded)),
      // KOHA pool short of the floor (thin campus coverage): fill from supp.
      ...takeFrom(supplementaryPool, kohaNeeded),
    ].slice(0, totalNeeded);
    const restoredLines = htmlPreserved
      ? restoredRawLines.map((line) => `BOOK_LINE::${line}`)
      : restoredRawLines;
    if (kept === 0 && restoredLines.length === 0) {
      // Nothing on-topic is verifiable: with a relevance floor in force the
      // honest outcome is an EMPTY section, not the model's off-topic or
      // unverifiable output. Without plan topics (legacy callers), keep the
      // first output untouched.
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
    // Institutional target cap: a model transcribing 30 grounded books must
    // not ship 30 lines — the ~15-entry rule applies to kept lines too, not
    // just the restoration pool (QA finding: 30 transcribed -> 29 shipped).
    const cappedGroundedLines =
      groundedLines.length > REFERENCE_TOTAL_ENTRIES
        ? (console.warn(`[ai/references] capped grounded lines ${groundedLines.length} -> ${REFERENCE_TOTAL_ENTRIES}`),
          groundedLines.slice(0, REFERENCE_TOTAL_ENTRIES))
        : groundedLines;
    // HTML-preserved sections reassemble with their group structure: tool
    // bullets under their original heading, book lines under a References
    // heading. Flat sections keep the flat join.
    if (htmlPreserved) {
      const toolLines = [];
      const bookLines = [];
      let currentIsTools = true;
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
        // Role sentences truncate to the tool name: 'LeOnS as the campus
        // learning management system for modules' -> 'LeOnS'. Cut at the
        // first role preposition.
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
      const booksHtml = bookLines.length > 0
        ? `<h4>References</h4><ul>${bookLines.map((l) => `<li>${humanizeReferenceEntries(l)}</li>`).join("")}</ul>`
        : "";
      result[key] = [toolsHtml, booksHtml].filter(Boolean).join("");
      return { kept: cappedGroundedLines.length, restored: restoredLines.length };
    }
    result[key] = [...cappedGroundedLines, ...restoredLines].join("\n");
    return { kept: cappedGroundedLines.length, restored: restoredLines.length };
  }
  return null;
}

module.exports = {
  repairReferencesFromCatalog,
  resolveRefIdSelection,
};
