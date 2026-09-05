"use strict";

// Grounded-citation verification for a generated references chunk (ai module): zero-lookup
// rejection, per-topic content coverage via the book_chunk vector store, the
// anti-fabrication check (every citation must appear in a lookupBook result),
// and the CSPC-KOHA majority rule. Returns feedback text for the single retry,
// or "" when the chunk passes. `final` mode only reports (no retry demanded).

const { searchChunks } = require("../../book-lookup");
const {
  KOHA_TAG,
  KOHA_MIN_CITES,
  SUPP_MAX_CITES,
  TOPIC_MATCH_LIMIT,
  TOPIC_MATCH_MIN_SIMILARITY,
} = require("./constants");
const {
  normalizeTitle,
  isCitationForTitle,
  extractCatalogLinkId,
  parseCatalogEntries,
} = require("./citation-matching");

// Citation lines from the reference text (raw, unmodified) — matching happens
// against tool-returned titles with bidirectional substring containment.
function citationLinesFrom(result, chunk) {
  const texts = chunk.keys.map((key) =>
    typeof result[key] === "string" ? result[key] : JSON.stringify(result[key] ?? ""),
  );
  return texts
    .join("\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 20);
}

// Catalog books the tool returned, as maps for the two matching signals:
// exact link id (biblionumber/DOI — authoritative) and normalized title
// (fallback; imported KOHA titles carry catalog punctuation the model may
// normalize away, so link matching decides when present).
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

// Which citation lines ground in the tool results, and which source balance
// the grounded ones carry. Authority order: exact link, then title containment.
function classifyCitationLines(citationLines, { titlesByNormalized, isKohaByLinkId }) {
  let kohaCitations = 0;
  let supplementaryCitations = 0;
  const fabricatedLines = [];
  for (const line of citationLines) {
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

// Institutional (non-academic) plan rows that no book can or should cover.
// Without this exemption every run reports a permanent false gap.
// Sources, most template-driven first: row_type marker ("care_week" — the
// structure's own institutional-week vocabulary, survives renames like
// "Enrichment Week"), then the topic-text regex as fallback.
const NON_ACADEMIC_TOPIC_PATTERN = /\bcare\s*week\b|consultation|orientation|final\s+exam|integration/i;

function isAcademicTopic(topic, rowType = null) {
  // row_type is the template's own marker — authoritative for revised
  // templates whose institutional weeks use different display names.
  if (typeof rowType === "string" && rowType.toLowerCase().includes("care")) {
    return false;
  }
  return !NON_ACADEMIC_TOPIC_PATTERN.test(String(topic ?? ""));
}

// Every plan topic needs >=1 cited book whose CONTENT (book_chunk
// embeddings) matches the topic; supplementary fallback when KOHA genuinely
// lacks the topic.
async function findUncoveredTopics(seedTopics, citationLines) {
  const uncovered = [];
  const supplementaryFilled = [];
  for (const topicEntry of seedTopics) {
    // Entries carry { text, rowType } from collectPlanTopics; plain strings
    // (older call sites) are treated as text-only.
    const topicText = typeof topicEntry === "string" ? topicEntry : topicEntry?.text;
    const rowType = typeof topicEntry === "string" ? null : topicEntry?.rowType;
    // CARE weeks, orientations, and exam-prep rows are administrative —
    // no catalog book will match them and that is correct. row_type is the
    // template's own marker and survives display-name renames.
    if (!isAcademicTopic(topicText, rowType)) continue;
    try {
      const kohaMatches = await searchChunks(topicText, {
        limit: TOPIC_MATCH_LIMIT,
        minSimilarity: TOPIC_MATCH_MIN_SIMILARITY,
        sourceTag: KOHA_TAG,
      });
      const isCoveredBy = (matches) =>
        matches.some((match) => citationLines.some((line) => isCitationForTitle(line, match.bookTitle)));
      if (isCoveredBy(kohaMatches)) continue;
      const allMatches = await searchChunks(topicText, {
        limit: TOPIC_MATCH_LIMIT,
        minSimilarity: TOPIC_MATCH_MIN_SIMILARITY,
      });
      if (isCoveredBy(allMatches)) supplementaryFilled.push(topicText);
      else {
        uncovered.push({
          topic: topicText,
          kohaSuggestions: kohaMatches.slice(0, 3).map((match) => match.bookTitle),
        });
      }
    } catch (err) {
      console.warn(`[ai/references] topic coverage check failed for "${topicText}":`, err?.message);
    }
  }
  return { uncovered, supplementaryFilled };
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
async function verifyReferencesCoverage(chunk, result, { seedTopics, toolTexts = [], final = false, onUncoveredTopics = null }) {
  const problems = [];

  // 1. Zero-lookup guard: references MUST come from real catalog results.
  if (toolTexts.length === 0) {
    return "\n\nCITATION GROUNDING REJECTED — you performed ZERO lookupBook searches. References must be grounded in catalog results: call lookupBook with each mandatory topic query FIRST, then cite only returned books.";
  }

  const citationLines = citationLinesFrom(result, chunk);

  // 2. Topic coverage.
  if (Array.isArray(seedTopics) && seedTopics.length > 0 && citationLines.length > 0) {
    const { uncovered, supplementaryFilled } = await findUncoveredTopics(seedTopics, citationLines);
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
  citationLinesFrom,
  isAcademicTopic,
  verifyReferencesCoverage,
};
