const { isAiEnabledLoop } = require("../../templates/utils/ai-template-schema");

/**
 * Template-driven, course-agnostic output-quality helpers shared by the
 * chunked and non-chunked generation paths. Pure functions — no DB/LLM access.
 */

function includeKeyFn(schemaOptions) {
  const { mode, targetSection, includeKeys } = schemaOptions ?? {};
  return (key) => {
    if (mode === "section") return key === targetSection;
    if (mode === "segment") return Array.isArray(includeKeys) ? includeKeys.includes(key) : false;
    return true;
  };
}

/** Active (AI-editable + mode-included) loops as [{ name, fields }] */
function activeLoopsFor(structure, schemaOptions) {
  if (!structure || typeof structure !== "object") return [];
  const include = includeKeyFn(schemaOptions);
  return (structure.loops ?? [])
    .filter((loop) => isAiEnabledLoop(loop) && include(loop.name))
    .map((loop) => ({
      name: loop.name,
      fields: [
        ...new Set(
          (loop.fields ?? [])
            .filter((f) => f && !f.locked && !String(f.name ?? "").startsWith("show_"))
            .map((f) => f.name),
        ),
      ],
    }))
    .filter((l) => l.fields.length > 0);
}

function isEmptyStr(v) {
  return typeof v !== "string" || v.trim() === "";
}

/**
 * Partial-row defects: rows where MORE THAN HALF of the loop's fields are empty.
 * Returns [{ key: loopName, rowIndex }].
 */
function findPartialRowDefects(parsedResult, loops) {
  const defects = [];
  for (const loop of loops ?? []) {
    const rows = parsedResult?.[loop.name];
    if (!Array.isArray(rows)) continue;
    rows.forEach((row, rowIndex) => {
      const fieldNames = Object.keys(row ?? {});
      const scope = fieldNames.length ? fieldNames : loop.fields;
      const empty = scope.filter((f) => isEmptyStr(row?.[f])).length;
      if (scope.length > 0 && empty > scope.length / 2) {
        defects.push({ key: loop.name, rowIndex });
      }
    });
  }
  return defects;
}

function stripAllEmptyRows(result, loops) {
  for (const loop of loops ?? []) {
    const rows = result?.[loop.name];
    if (!Array.isArray(rows)) continue;
    result[loop.name] = rows.filter(
      (row) => !Object.values(row ?? {}).every((v) => isEmptyStr(v)),
    );
  }
}

function normalizeText(s) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function rowWords(row) {
  return normalizeText(Object.values(row ?? {}).join(" ")).split(" ").filter(Boolean);
}

/**
 * A reference row is verified when a run of >= MIN_WORDS consecutive normalized
 * words from the row appears in the collected lookupBook tool output corpus.
 */
function verifyReferenceRows(parsedResult, referenceLoopNames, toolTexts) {
  const corpus = normalizeText((toolTexts ?? []).join("\n"));
  const names = referenceLoopNames.filter((n) => Array.isArray(parsedResult?.[n]));
  let total = 0;
  let unverified = 0;
  for (const name of names) {
    for (const row of parsedResult[name]) {
      total += 1;
      const words = rowWords(row);
      if (words.length === 0) {
        unverified += 1;
        continue;
      }
      let found = false;
      const maxSize = Math.min(words.length, 14);
      for (let size = maxSize; size >= 2 && !found; size--) {
        for (let i = 0; i + size <= words.length; i++) {
          if (corpus.includes(words.slice(i, i + size).join(" "))) {
            found = true;
            break;
          }
        }
      }
      if (!found) unverified += 1;
    }
  }
  return { total, unverified };
}

const PCT_TOKEN = /\d+(?:\.\d+)?\s*%/g;

function collectStrings(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => collectStrings(v, out));
  return out;
}

/**
 * Generic weight-consistency post-check: percentage tokens per top-level
 * section key. Conflict when two keys with non-zero totals differ by >1pt and
 * at least one totals meaningfully away from zero.
 */
function checkWeightConflicts(resultObj, tolerance = 1) {
  const totals = {};
  for (const [key, value] of Object.entries(resultObj ?? {})) {
    const sum = collectStrings(value).reduce(
      (acc, s) =>
        acc +
        (String(s).match(PCT_TOKEN) ?? []).reduce(
          (a, t) => a + parseFloat(t),
          0,
        ),
      0,
    );
    if (sum > 0) totals[key] = Math.round(sum * 100) / 100;
  }
  const values = Object.values(totals);
  let conflict = false;
  if (values.length >= 2) {
    const max = Math.max(...values);
    const min = Math.min(...values);
    conflict = max - min > tolerance && min > 1;
  }
  return { conflict, totals };
}

/**
 * One combined feedback message naming the concrete problems, demanding a fix.
 */
function findVocabularyDefects(parsedResult) {
  const definedKeyRe = /outcome|alignment/i;
  const bannedTokenRe = /\b(?:ILO|PEO|TLO)\s*-?\s*\d{1,2}\b/gi;
  const codeRe = /\b(CO|PO)\s?-?\s?(\d{1,2})\b/g;
  const normalizeCode = (prefix, num) => `${prefix.toUpperCase()}${num}`;
  const defined = new Set();
  const referenced = new Set();
  const bannedTokens = new Set();

  for (const [key, value] of Object.entries(parsedResult ?? {})) {
    if (!definedKeyRe.test(key)) continue;
    for (const text of collectStrings(value)) {
      for (const match of text.matchAll(codeRe)) {
        defined.add(normalizeCode(match[1], match[2]));
      }
    }
  }

  for (const text of collectStrings(parsedResult)) {
    for (const match of text.matchAll(bannedTokenRe)) {
      bannedTokens.add(match[0].toUpperCase().replace(/[\s-]+/g, ""));
    }
    for (const match of text.matchAll(codeRe)) {
      referenced.add(normalizeCode(match[1], match[2]));
    }
  }

  const orphans = [...referenced].filter((code) => !defined.has(code)).sort();
  return { orphans, bannedTokens: [...bannedTokens].sort() };
}

/**
 * Duplicate-reference detector: flags reference rows whose normalized token
 * overlap is >= 80% (same work cited twice within or across reference loops).
 */
function rowTokenSet(row) {
  return new Set(
    normalizeText(Object.values(row ?? {}).join(" ")).split(" ").filter(Boolean),
  );
}

function tokenOverlap(aTokens, bTokens) {
  if (aTokens.size === 0 || bTokens.size === 0) return 0;
  let intersection = 0;
  for (const t of aTokens) if (bTokens.has(t)) intersection++;
  return intersection / Math.min(aTokens.size, bTokens.size);
}

function findDuplicateReferences(parsedResult, referenceLoopNames) {
  const duplicates = [];
  const seen = [];
  const names = (referenceLoopNames ?? []).filter(
    (name) => Array.isArray(parsedResult?.[name]),
  );
  for (const name of names) {
    parsedResult[name].forEach((row, rowIndex) => {
      const tokens = rowTokenSet(row);
      if (tokens.size === 0) return;
      const match = seen.find((prev) => tokenOverlap(prev.tokens, tokens) >= 0.8);
      if (match) {
        duplicates.push({
          key: name,
          rows: [match.rowIndex, rowIndex],
        });
        return;
      }
      seen.push({ key: name, rowIndex, tokens });
    });
  }
  return { count: duplicates.length, duplicates };
}

const OUTCOME_LINE_RE =
  /^(?:[-*▪•]\s*)?(?:\d+[.)]\s*)?(?:(?:course\s+)?(?:CO|outcome)\s?\d{1,2}\s*[:.)-]?\s*)?([a-zA-Z]{3,})\b/i;

/**
 * Outcome verb-uniqueness detector: extracts the leading verb of each outcome
 * line across outcome-bearing keys; repeated verbs are defects.
 * count = number of EXCESS occurrences beyond the first.
 */
function findOutcomeVerbDuplicates(parsedResult) {
  const counts = new Map();
  for (const [key, value] of Object.entries(parsedResult ?? {})) {
    if (!/outcome/i.test(key)) continue;
    for (const text of collectStrings(value)) {
      for (const rawLine of String(text ?? "").split("\n")) {
        const line = rawLine.trim();
        if (!line || /^week\b/i.test(line)) continue;
        const match = line.match(OUTCOME_LINE_RE);
        if (!match) continue;
        const verb = match[1].toLowerCase();
        counts.set(verb, (counts.get(verb) ?? 0) + 1);
      }
    }
  }
  const duplicates = [...counts.entries()]
    .filter(([, n]) => n > 1)
    .map(([verb, n]) => ({ verb, count: n }));
  return {
    count: duplicates.reduce((sum, d) => sum + (d.count - 1), 0),
    duplicates,
  };
}

const BARE_OUTCOME_CODE_RE = /^\s*CO\s?\d+\s*\.?\s*$/i;

/**
 * Bare outcome-code detector: outcome-bearing cells must hold complete,
 * verb-prefixed statements; a cell that is ONLY a code ("CO1") is a defect.
 */
function findBareOutcomeCodes(parsedResult) {
  const samples = [];
  for (const [key, value] of Object.entries(parsedResult ?? {})) {
    if (!/outcome|alignment/i.test(key)) continue;
    for (const text of collectStrings(value)) {
      const cell = String(text ?? "").trim();
      if (cell && BARE_OUTCOME_CODE_RE.test(cell)) {
        samples.push({ key, cell });
      }
    }
  }
  return { count: samples.length, samples };
}

function buildQualityFeedback({ partialDefects = [], refStats = null, weightStats = null, vocabularyDefects = null, duplicateRefs = null, verbDuplicates = null, bareOutcomeCodes = null }) {
  const parts = [];

  if (partialDefects.length > 0) {
    const byKey = {};
    for (const d of partialDefects) {
      if (d.rowIndex >= 0) (byKey[d.key] ??= []).push(d.rowIndex);
      else byKey[d.key] ??= [];
    }
    const detail = Object.entries(byKey)
      .map(([key, idxs]) => (idxs.length ? `"${key}" rows [${idxs.join(", ")}]` : `"${key}" (entire rows)`))
      .join("; ");
    parts.push(
      `QUALITY DEFECTS: the following loop rows have MOSTLY EMPTY cells: ${detail}. Regenerate these sections populating EVERY field of EVERY listed row with complete, specific academic content (no placeholders like "None", "TBA", or "N/A").`,
    );
  }

  if (refStats && refStats.total > 0 && refStats.unverified / refStats.total > 0.3) {
    parts.push(
      `REFERENCE FIDELITY: ${refStats.unverified} of ${refStats.total} reference rows do not match the book results returned by the lookupBook tool. Cite ONLY books present in the tool results, copying author names, year, title, edition, and publisher VERBATIM exactly as given. Do not invent or alter editions or years.`,
    );
  }

  if (weightStats?.conflict) {
    const detail = Object.entries(weightStats.totals)
      .map(([k, v]) => `${k}: ${v}%`)
      .join(", ");
    parts.push(
      `WEIGHT INCONSISTENCY: sections report conflicting assessment weight distributions (${detail}). Use ONE consistent distribution across ALL sections; every distribution must sum to exactly 100%.`,
    );
  }

  if (vocabularyDefects && (vocabularyDefects.bannedTokens.length > 0 || vocabularyDefects.orphans.length > 0)) {
    const bannedDetail = vocabularyDefects.bannedTokens.length
      ? `replace these invented outcome tokens with the canonical CO/PO codes from the template: ${vocabularyDefects.bannedTokens.join(", ")}.`
      : null;
    const orphanDetail = vocabularyDefects.orphans.length
      ? `these outcome codes are referenced but never defined in the outcomes/alignment sections — remove them or define them: ${vocabularyDefects.orphans.join(", ")}.`
      : null;
    const vocabDetail = [bannedDetail, orphanDetail].filter(Boolean).join(" And ");
    parts.push(
      `OUTCOME VOCABULARY VIOLATION: ${vocabDetail} Use ONLY the outcome codes established by the template's OUTPUT JSON SHAPE and Selected Program Outcomes.`,
    );
  }

  if (duplicateRefs && duplicateRefs.count > 0) {
    const detail = duplicateRefs.duplicates
      .map((d) => `"${d.key}" rows [${d.rows.join(", ")}]`)
      .join("; ");
    parts.push(
      `DUPLICATE REFERENCES: remove duplicate entries \u2014 ${detail}. The same work appears more than once; cite each distinct title exactly ONCE (dedupe by normalized title across all reference sections).`,
    );
  }

  if (verbDuplicates && verbDuplicates.count > 0) {
    const detail = verbDuplicates.duplicates
      .map((d) => `${d.verb} (x${d.count})`)
      .join(", ");
    parts.push(
      `OUTCOME VERB REPETITION: use a distinct Bloom-taxonomy verb per course outcome \u2014 repeated leading verbs: ${detail}.`,
    );
  }

  if (bareOutcomeCodes && bareOutcomeCodes.count > 0) {
    const example = bareOutcomeCodes.samples[0]?.cell ?? "CO1";
    parts.push(
      `BARE OUTCOME CODES: ${bareOutcomeCodes.count} outcome cell(s) contain only a code (e.g. "${example}") instead of a statement. Rewrite each bare CO code as the full outcome statement defined upstream \u2014 every course_outcome/outcome cell MUST be ONE complete verb-prefixed outcome statement (e.g. "CO1: Explain ..."), never a bare code.`,
    );
  }

  return parts.length ? "\n\nCRITICAL REVISION REQUIRED:\n- " + parts.join("\n- ") : "";
}

module.exports = {
  activeLoopsFor,
  findPartialRowDefects,
  stripAllEmptyRows,
  verifyReferenceRows,
  checkWeightConflicts,
  findVocabularyDefects,
  findDuplicateReferences,
  findOutcomeVerbDuplicates,
  findBareOutcomeCodes,
  buildQualityFeedback,
};
