"use strict";

// Verify grounded citations for a generated references chunk in the AI module.
// Checks include zero-lookup rejection, per-topic content coverage,
// anti-fabrication verification, and the CSPC-KOHA majority rule.
// Returns feedback text for retries or an empty string when verification passes.
// The final mode reports status without requesting retries.

const { parseFragment } = require("parse5");
const { searchChunks } = require("../../book-lookup");
const {
  KOHA_TAG,
  KOHA_MIN_CITES,
  SUPP_MAX_CITES,
  REF_MIN_RECENT_ENTRIES,
  REF_RECENCY_WINDOW_YEARS,
  TOPIC_MATCH_LIMIT,
  TOPIC_SEARCH_CONCURRENCY,
  TOPIC_MATCH_MIN_SIMILARITY,
} = require("./constants");
const {
  normalizeTitle,
  isCitationForTitle,
  extractCatalogLinkId,
  parseCatalogEntries,
} = require("./citation-matching");

// Extract citation lines from reference text without modification.
// Match lines against catalog titles using bidirectional substring checks.
function citationLinesFrom(result, chunk) {
  const texts = chunk.keys.map((key) =>
    typeof result[key] === "string" ? result[key] : JSON.stringify(result[key] ?? ""),
  );
  return texts.flatMap(text => {
    const lines = [];
    let line = "";
    const flush = () => { if (line.trim()) lines.push(line.trim()); line = ""; };
    const visit = node => {
      const block = ["li", "p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "br"].includes(node.tagName);
      if (block) flush();
      if (node.nodeName === "#text") line += node.value;
      for (const child of node.childNodes ?? []) visit(child);
      if (node.tagName === "a") {
        const href = node.attrs?.find(attribute => attribute.name === "href")?.value;
        if (href && !line.includes(href)) line += ` ${href}`;
      }
      if (block) flush();
    };
    visit(parseFragment(text));
    flush();
    return lines.flatMap(value => value.split("\n")).map(value => value.trim()).filter(value => value.length > 20);
  });
}

// Map returned catalog books by link ID (authoritative) and normalized title (fallback).
function catalogLookupMaps(toolTexts) {
  const entries = parseCatalogEntries(toolTexts);
  const titlesByNormalized = new Map();
  const isKohaByLinkId = new Map();
  for (const entry of entries) {
    titlesByNormalized.set(normalizeTitle(entry.title), entry.isKoha);
    if (entry.link) {
      const linkId = extractCatalogLinkId(entry.link);
      if (linkId) isKohaByLinkId.set(linkId, entry.isKoha);
    }
  }
  return { titlesByNormalized, isKohaByLinkId };
}

// A citation line that names a book (author-year-title shape). Institutional
// entries copied from template example content — websites, organizations,
// databases, tools ("Commission on Higher Education. (n.d.). …", "Zotero.
// https://…") — are not books and are exempt from the fabricated-citation
// and source-balance checks.
const YEAR_RE = /\b(1[89]\d{2}|20\d{2})\b|\(unknown year\)/;
// Institutional sites that appear in template reference sections: government
// and academic portals, indexes, and writing tools. Their links do not
// indicate a book entry.
const NON_BOOK_LINK_RE = /(?:\.gov\b|\.gov\.|\.edu\/|doaj\.org|eric\.ed\.gov|semanticscholar\.org|tandfonline\.com|onlinelibrary\.wiley\.com|zotero\.org|endnote\.com|grammarly\.com|turnitin\.com|publicationethics\.org|ched\.gov\.ph|privacy\.gov\.ph)/i;
// Words that mark a database/tool entry rather than a book.
const NON_BOOK_WORDS_RE = /\b(database|portal|writing tool|reference manager|plagiarism|similarity index|standards and guidelines|guidelines)\b/i;

function isBookCitationLine(line) {
  if (!YEAR_RE.test(line)) return false;
  if (NON_BOOK_LINK_RE.test(line)) return false;
  if (NON_BOOK_WORDS_RE.test(line)) return false;
  // A catalog link or DOI implies a book entry.
  if (/biblionumber=\d+|doi\.org/i.test(line)) return true;
  // No link: a book citation carries a multi-word title after the year.
  // Tool entries are typically "Name. https://…" or single words.
  const afterYear = line.split(YEAR_RE).slice(1).join(" ");
  return afterYear.replace(/[^\w\s]/g, " ").trim().split(/\s+/).filter(Boolean).length >= 3;
}

// Count the book citations a panel can verify as current: a real publication
// year inside the window. YEAR_RE stays untouched (it also splits lines above);
// this uses its own capture. Undated and "(unknown year)" entries never count.
function countRecentBookCitations(lines, windowYears) {
  const cutoff = new Date().getFullYear() - windowYears;
  let recent = 0;
  let undated = 0;
  for (const line of lines) {
    if (!isBookCitationLine(line)) continue;
    const match = line.match(/\b(1[89]\d{2}|20\d{2})\b/);
    if (!match) undated += 1;
    else if (Number(match[1]) >= cutoff) recent += 1;
  }
  return { recent, undated };
}

// Citations that name a year older than an explicitly requested window. An
// instructor who asked for "sources from the last five years" means it: the
// standing quota only guarantees some recent entries, it never forbids an old
// one, so out-of-window titles must be sent back for replacement while they are
// still cheap to swap. Undated citations are left to the quota rule above.
function findOutOfWindowCitations(lines, yearFloor) {
  if (!Number.isInteger(yearFloor)) return [];
  return lines.filter((line) => {
    if (!isBookCitationLine(line)) return false;
    const match = line.match(/\b(1[89]\d{2}|20\d{2})\b/);
    return match && Number(match[1]) < yearFloor;
  });
}

// Classify citation lines by catalog matches and source balance.
// Priority order: exact link ID, then title substring match.
function classifyCitationLines(citationLines, { titlesByNormalized, isKohaByLinkId }) {
  let kohaCitations = 0;
  let supplementaryCitations = 0;
  const fabricatedLines = [];
  for (const line of citationLines) {
    if (!isBookCitationLine(line)) continue;
    const linkId = extractCatalogLinkId(line);
    const linkMatch = linkId !== null ? isKohaByLinkId.get(linkId) : undefined;
    if (linkMatch !== undefined) {
      if (linkMatch) kohaCitations++;
      else supplementaryCitations++;
      continue;
    }
    const matchedTitle = [...titlesByNormalized.keys()].find((title) => isCitationForTitle(line, title));
    if (matchedTitle) {
      if (titlesByNormalized.get(matchedTitle)) kohaCitations++;
      else supplementaryCitations++;
      continue;
    }
    fabricatedLines.push(line);
  }
  return { kohaCitations, supplementaryCitations, fabricatedLines };
}

// Exclude institutional non-academic plan rows from book coverage checks.
// Without this exclusion, runs report false coverage gaps.
// Template CARE markers and unambiguous administrative labels are exempt.
const { isAcademicTopic, extractAcademicSubtopics } = require("./plan-topics");

// Each plan topic requires at least one cited book with matching chunk embeddings.
// Use supplementary books when the KOHA catalog lacks matching titles.
async function findUncoveredTopics(seedTopics, citationLines) {
  const uncovered = [];
  const supplementaryFilled = [];
  const unavailable = [];
  const topics = [...new Set(seedTopics.flatMap(entry => extractAcademicSubtopics(
    typeof entry === "string" ? entry : entry?.text,
    typeof entry === "string" ? null : entry?.rowType,
  )))];
  for (let offset = 0; offset < topics.length; offset += TOPIC_SEARCH_CONCURRENCY) {
    const results = await Promise.all(topics.slice(offset, offset + TOPIC_SEARCH_CONCURRENCY).map(async topicText => {
      try {
        let searchIncomplete = false;
        const onStatus = status => { searchIncomplete ||= Boolean(status.vectorFailed || status.keywordFailed); };
        const kohaMatches = await searchChunks(topicText, {
          limit: TOPIC_MATCH_LIMIT,
          minSimilarity: TOPIC_MATCH_MIN_SIMILARITY,
          sourceTag: KOHA_TAG,
          onStatus,
        });
        const isCoveredBy = (matches) => matches.some((match) => citationLines.some((line) => {
          const citationId = extractCatalogLinkId(line);
          if (citationId) {
            const urls = Array.isArray(match.bookSourceUrls) ? match.bookSourceUrls : [];
            return urls.some(url => extractCatalogLinkId(url) === citationId);
          }
          return isCitationForTitle(line, match.bookTitle);
        }));
        if (isCoveredBy(kohaMatches)) return null;
        const allMatches = await searchChunks(topicText, {
          limit: TOPIC_MATCH_LIMIT,
          minSimilarity: TOPIC_MATCH_MIN_SIMILARITY,
          onStatus,
        });
        if (isCoveredBy(allMatches)) return { supplementary: topicText };
        if (searchIncomplete) return { unavailable: topicText };
        else {
          return { uncovered: {
            topic: topicText,
            kohaSuggestions: kohaMatches.slice(0, 3).map((match) => match.bookTitle),
          } };
        }
      } catch (err) {
        console.warn(`[ai/references] topic coverage check failed for "${topicText}":`, err?.message);
        return { unavailable: topicText };
      }
    }));
    for (const result of results) {
      if (result?.supplementary) supplementaryFilled.push(result.supplementary);
      if (result?.uncovered) uncovered.push(result.uncovered);
      if (result?.unavailable) unavailable.push(result.unavailable);
    }
  }
  return { uncovered, supplementaryFilled, unavailable };
}

/**
 * Verify a generated references chunk against the catalog lookups.
 * @param {{keys: string[]}} chunk - the references chunk (its keys carry the output)
 * @param {object} result - generated suggestion object
 * @param {{seedTopics: string[]|null, toolTexts: string[], final: boolean, onUncoveredTopics?: Function}} options
 *   seedTopics: learning-plan topics the citations must cover;
 *   toolTexts: raw lookupBook outputs the model saw;
 *   final: report-only mode (used after the retry, before repair);
 *   onUncoveredTopics: receives the uncovered topic strings — the repair uses
 *     them to drive its topic-based restore pool.
 * @returns {string} feedback text for the retry, "" when the chunk passes
 */
async function verifyReferencesCoverage(chunk, result, { seedTopics, toolTexts = [], final = false, yearFloor = null, ledger = null, onUncoveredTopics = null }) {
  const problems = [];

  // 1. Zero-lookup guard: references MUST come from real catalog results.
  if (toolTexts.length === 0) {
    return "\n\nCITATION GROUNDING REJECTED — you performed ZERO lookupBook searches. References must be grounded in catalog results: call lookupBook with each mandatory topic query FIRST, then cite only returned books.";
  }

  const citationLines = citationLinesFrom(result, chunk);

  // 2. Topic coverage.
  if (Array.isArray(seedTopics) && seedTopics.length > 0 && citationLines.length > 0) {
    const { uncovered, supplementaryFilled, unavailable } = await findUncoveredTopics(seedTopics, citationLines);
    if (onUncoveredTopics && uncovered.length > 0) onUncoveredTopics(uncovered.map((u) => u.topic));
    if (uncovered.length > 0 && !final) {
      problems.push(
        `CITED BOOKS DO NOT COVER THE COURSE TOPICS. For each topic below, replace or add a citation to a book whose content matches it (top matching CSPC library books listed):\n` +
          uncovered
            .map((u) => `- "${u.topic}" → suggested: ${u.kohaSuggestions.join("; ") || "(no KOHA content match — use best supplementary match)"}`)
            .join("\n"),
      );
    }
    if (uncovered.length > 0 && final) {
      problems.push(`topics uncovered after retry: ${uncovered.map((u) => u.topic).join(", ")}`);
    }
    if (unavailable.length > 0) {
      problems.push(`topic coverage search unavailable; coverage not determined: ${unavailable.join(", ")}`);
    }
    if (supplementaryFilled.length > 0 && !final) {
      // Acceptable by policy — surfaced for the log, not the retry feedback.
      problems.push(`__log_only__topics filled by supplementary books (KOHA lacks them): ${supplementaryFilled.join(", ")}`);
    }
  }

  // 3. Grounded-citation + KOHA majority checks.
  const lookupMaps = catalogLookupMaps(toolTexts);
  if (lookupMaps.titlesByNormalized.size > 0 || lookupMaps.isKohaByLinkId.size > 0) {
    const { kohaCitations, supplementaryCitations, fabricatedLines } =
      classifyCitationLines(citationLines, lookupMaps);
    // Anti-fabrication: inventing plausible-sounding entries (e.g. a
    // nonexistent campus press) to satisfy the KOHA quota is the measured
    // failure mode this rejects.
    if (fabricatedLines.length > 0) {
      if (!final) {
        problems.push(
          `FABRICATED CITATIONS REJECTED — these entries do NOT appear in any lookupBook result and must be removed or replaced with actual returned books:\n${fabricatedLines.slice(0, 15).map((line) => `- ${line}`).join("\n")}`,
        );
      } else {
        problems.push(`citations not in tool results: ${fabricatedLines.length}`);
      }
    }
    if (!final && (kohaCitations < KOHA_MIN_CITES || supplementaryCitations > SUPP_MAX_CITES)) {
      problems.push(
        `CITATION SOURCE BALANCE REJECTED — provide ~15 entries total: at least ${KOHA_MIN_CITES} from ${KOHA_TAG} (campus library) results and at most ${SUPP_MAX_CITES} from supplementary sources. Current: ${kohaCitations} campus-library / ${supplementaryCitations} supplementary out of ${citationLines.length} entries. The lookupBook results are sorted campus-library-first — cite more of the CSPC_LIBRARY entries and drop non-returned books. Do NOT pad the list beyond 15 entries.`,
      );
    }
    // A source already supplied by the other engine in this run is a duplicate
    // the instructor would have to delete by hand, so it is repaired while the
    // model can still swap it and only logged if it persists.
    const claimed = ledger ? ledger.claimed(citationLines) : [];
    if (claimed.length > 0) {
      if (!final) {
        problems.push(`DUPLICATE CITATIONS REJECTED — these sources were already added elsewhere in this request; choose different verified records: ${claimed.map((line) => line.slice(0, 70)).join(" | ")}.`);
      } else {
        problems.push(`__log_only__citation duplicated across the request: ${claimed.length}`);
      }
    }
    // Recency: an undated citation cannot be verified as current, so a list
    // that leans on them fails the institutional rule regardless of its size.
    const { recent, undated } = countRecentBookCitations(citationLines, REF_RECENCY_WINDOW_YEARS);
    if (recent < REF_MIN_RECENT_ENTRIES) {
      if (!final) {
        problems.push(
          `RECENCY REJECTED — at least ${REF_MIN_RECENT_ENTRIES} of your entries must be books published within the last ${REF_RECENCY_WINDOW_YEARS} years. Current: ${recent} recent, ${undated} without a year. Recent titles are lifted in each lookupBook result — pick the entries that carry a publication year within the window until at least ${REF_MIN_RECENT_ENTRIES} qualify, replacing (unknown year) entries wherever a dated match exists.`,
        );
      } else {
        problems.push(`recency: ${recent} within ${REF_RECENCY_WINDOW_YEARS} years, ${undated} undated`);
      }
    }
    const stale = findOutOfWindowCitations(citationLines, yearFloor);
    if (stale.length > 0) {
      if (!final) {
        problems.push(
          `OUT-OF-WINDOW CITATIONS REJECTED — this request named sources published from ${yearFloor} onward. Replace these with catalog records inside that window: ${stale.map((line) => line.slice(0, 70)).join(" | ")}.`,
        );
      } else {
        problems.push(`out of window: ${stale.length} before ${yearFloor}`);
      }
    }
    if (final) {
      problems.push(`koha share: ${kohaCitations} campus / ${supplementaryCitations} supplementary`);
    }
  }

  if (final) return problems.length > 0 ? problems.join("; ") : "";
  const actionable = problems.filter((problem) => !problem.startsWith("__log_only__"));
  if (problems.some((problem) => problem.startsWith("__log_only__"))) {
    console.warn(`[ai/references] ${problems.find((problem) => problem.startsWith("__log_only__")).replace("__log_only__", "")}`);
  }
  return actionable.join("\n");
}

module.exports = {
  isAcademicTopic,
  isBookCitationLine,
  findOutOfWindowCitations,
  verifyReferencesCoverage,
};
