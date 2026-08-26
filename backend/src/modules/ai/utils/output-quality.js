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

const ARTIFACT_RE = /(?:\d+\s*%)|Chapter|client|prototype|SMART|artifact|deliverable|defense|manuscript|publication/i;
const YEAR_RE = /\b(19|20)\d{2}\b/;
const TOOLKIT_PHRASES = [
  "lecture", "leons", "turnitin", "buzz session", "real-time consultation", "real time consultation",
  "case analysis", "hands-on", "hands on", "group discussion", "cooperative learning", "group dynamics",
  "interactive", "brainstorming", "peer review", "laboratory", "case study", "q&a", "simulation",
  "workshop", "demo", "presentation", "consultation", "hands-on activity", "focused discussion",
  "cooperative", "interactive discussion",
];

function isLpLoopName(name) {
  return /learning_plan|tlm|teaching[-_]?learning/i.test(String(name ?? ""));
}

function isCareRow(row) {
  if (!row || typeof row !== "object") return false;
  if (String(row.row_type ?? "").toLowerCase() === "care_week") return true;
  const joined = Object.values(row).join(" ");
  return /\bCARE\b/i.test(joined);
}

function detectIndicatorLoops(structure) {
  const loops = (structure?.loops ?? []);
  return loops.filter((loop) => {
    const fields = loop.fields ?? [];
    const hasOutcome = fields.some((f) => /outcome|objective/i.test(String(f?.name ?? "")));
    const unlocked = fields.filter((f) => f && !f.locked);
    const hasIndicator = unlocked.some((f) => /indicator|evidence/i.test(String(f?.name ?? "")));
    return hasOutcome && hasIndicator;
  });
}

function findIndicatorArtifactDefects(parsedResult, structure = null) {
  const defects = [];
  let loops = [];
  if (structure) {
    loops = detectIndicatorLoops(structure);
  } else {
    // fallback heuristic: keys with both outcome and indicator in name
    loops = Object.keys(parsedResult ?? {}).filter((k) => /outcome/i.test(k)).map((k) => ({ name: k, fields: [{ name: "indicator" }] }));
  }
  const loopNames = new Set(loops.map((l) => l.name));
  // If structure not supplied or loops empty, fallback to scanning topic keys that look indicator-bearing
  const targets = loops.length > 0 ? loops : Object.keys(parsedResult ?? {}).map((k) => ({ name: k }));
  for (const loop of targets) {
    const rows = parsedResult?.[loop.name];
    if (!Array.isArray(rows)) continue;
    // find indicator field name if structure known
    let indicatorField = null;
    if (structure) {
      const def = loops.find((l) => l.name === loop.name);
      if (def) {
        const unlocked = (def.fields ?? []).filter((f) => f && !f.locked);
        const found = unlocked.find((f) => /indicator|evidence/i.test(String(f?.name ?? "")));
        indicatorField = found?.name ?? null;
      }
    }
    // fallback: guess indicator field per row
    rows.forEach((row, rowIndex) => {
      if (!row || typeof row !== "object") return;
      let text = "";
      if (indicatorField && typeof row[indicatorField] === "string") {
        text = row[indicatorField];
      } else {
        // try any field containing indicator/evidence, else join all string values
        const cand = Object.entries(row).find(([k]) => /indicator|evidence/i.test(k));
        if (cand && typeof cand[1] === "string") text = cand[1];
        else text = Object.values(row).filter((v) => typeof v === "string").join(" ");
      }
      if (!text || !text.trim()) return;
      // skip empty indicator? that's partial defect already
      if (!ARTIFACT_RE.test(text)) {
        defects.push({ key: loop.name, rowIndex, text: String(text).slice(0, 120) });
      }
    });
  }
  return { count: defects.length, defects };
}

function countToolkitHits(text) {
  const lower = String(text ?? "").toLowerCase();
  let count = 0;
  for (const phrase of TOOLKIT_PHRASES) {
    if (lower.includes(phrase)) count++;
  }
  return count;
}

function findLearningPlanToolDefects(parsedResult, structure = null) {
  const defects = [];
  const loops = structure ? (structure.loops ?? []).filter(isLpLoopName) : Object.keys(parsedResult ?? {}).filter(isLpLoopName).map((n) => ({ name: n }));
  const targetNames = loops.length > 0 ? loops.map((l) => l.name ?? l) : Object.keys(parsedResult ?? {}).filter(isLpLoopName);
  for (const name of targetNames) {
    const key = typeof name === "string" ? name : name.name;
    const rows = parsedResult?.[key];
    if (!Array.isArray(rows)) continue;
    // find TLA field name if possible
    let tlaField = null;
    if (structure) {
      const def = (structure.loops ?? []).find((l) => l.name === key);
      if (def) {
        const cand = (def.fields ?? []).find((f) => /tla|teaching|activity/i.test(String(f?.name ?? "")));
        tlaField = cand?.name ?? null;
      }
    }
    rows.forEach((row, rowIndex) => {
      if (isCareRow(row)) return;
      let text = "";
      if (tlaField && typeof row[tlaField] === "string") text = row[tlaField];
      else {
        const cand = Object.entries(row).find(([k]) => /tla|teaching|activity/i.test(k));
        if (cand && typeof cand[1] === "string") text = cand[1];
        else text = Object.values(row).filter((v) => typeof v === "string").join(" ");
      }
      const hits = countToolkitHits(text);
      if (hits < 2) {
        defects.push({ key, rowIndex, hits, text: String(text).slice(0, 120) });
      }
    });
  }
  return { count: defects.length, defects };
}

function findLearningPlanReferenceDefects(parsedResult, structure = null) {
  const defects = [];
  const loops = structure ? (structure.loops ?? []).filter(isLpLoopName) : Object.keys(parsedResult ?? {}).filter(isLpLoopName).map((n) => ({ name: n }));
  const targetNames = loops.length > 0 ? loops.map((l) => l.name ?? l) : Object.keys(parsedResult ?? {}).filter(isLpLoopName);
  for (const name of targetNames) {
    const key = typeof name === "string" ? name : name.name;
    const rows = parsedResult?.[key];
    if (!Array.isArray(rows)) continue;
    let refField = null;
    if (structure) {
      const def = (structure.loops ?? []).find((l) => l.name === key);
      if (def) {
        const cand = (def.fields ?? []).find((f) => /reference/i.test(String(f?.name ?? "")));
        refField = cand?.name ?? null;
      }
    }
    rows.forEach((row, rowIndex) => {
      if (isCareRow(row)) return;
      let text = "";
      if (refField && typeof row[refField] === "string") text = row[refField];
      else {
        const cand = Object.entries(row).find(([k]) => /reference/i.test(k));
        if (cand && typeof cand[1] === "string") text = cand[1];
        else if (typeof row.references === "string") text = row.references;
        else text = "";
      }
      if (!YEAR_RE.test(String(text ?? ""))) {
        defects.push({ key, rowIndex, text: String(text ?? "").slice(0, 120) });
      }
    });
  }
  return { count: defects.length, defects };
}

function stripHtml(s) {
  return String(s ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function findRubricProseDefects(parsedResult, structure = null) {
  const defects = [];
  const bandRe = /\b\d{1,2}\s*-\s*\d{1,2}\b/g;
  const bandCheckRe = /\b\d{1,2}\s*-\s*\d{1,2}\b/;
  // Identify rubric-like keys: name contains assessment/rubric OR value contains band pattern
  const rubricKeys = Object.keys(parsedResult ?? {}).filter((k) => {
    if (/assessment|rubric/i.test(k)) return true;
    const vals = collectStrings(parsedResult[k]);
    return vals.some((v) => bandCheckRe.test(String(v)));
  });
  // Also add structure-detected rubric variables/loops if structure provided
  if (structure) {
    for (const v of structure.variables ?? []) {
      if (/assessment|rubric/i.test(`${v?.label ?? ""} ${v?.aiConfig?.promptHint ?? ""}`) && !rubricKeys.includes(v.name)) {
        if (parsedResult?.[v.name] !== undefined) rubricKeys.push(v.name);
      }
    }
    for (const l of structure.loops ?? []) {
      if (/assessment|rubric/i.test(`${l?.label ?? ""} ${l?.aiConfig?.promptHint ?? ""}`) && !rubricKeys.includes(l.name)) {
        if (parsedResult?.[l.name] !== undefined) rubricKeys.push(l.name);
      }
    }
  }
  for (const key of rubricKeys) {
    const vals = collectStrings(parsedResult[key]);
    for (const raw of vals) {
      const text = stripHtml(raw);
      // Filter to rubric-like bands (max >=9) to avoid matching chapter ranges like "1-5"
      // and exclude Week ranges like "Weeks 10-11" (false positive for rubric bands)
      const allMatches = [...text.matchAll(bandRe)];
      const rubricMatches = allMatches.filter((m) => {
        const pre = text.slice(Math.max(0, m.index - 6), m.index);
        if (/Weeks?\s*$/i.test(pre)) return false;
        const token = m[0];
        const nums = token.split(/\s*-\s*/).map((n) => Number(n.trim()));
        if (nums.length !== 2 || nums.some((n) => Number.isNaN(n))) return false;
        return Math.max(nums[0], nums[1]) >= 9;
      });
      if (rubricMatches.length === 0) continue;
      let badCells = 0;
      for (let i = 0; i < rubricMatches.length; i++) {
        const start = rubricMatches[i].index + rubricMatches[i][0].length;
        const end = rubricMatches[i + 1]?.index ?? text.length;
        const descriptor = text.slice(start, end).split(/[\n|]/)[0].trim();
        // Remove leading punctuation/colons
        const cleaned = descriptor.replace(/^[:\-\s]+/, "");
        const words = cleaned.split(/\s+/).filter(Boolean);
        const wordCount = words.filter((w) => !/^\d/.test(w) && w.length > 1).length;
        if (wordCount > 0 && wordCount < 15) badCells++;
        if (wordCount === 0) badCells++;
      }
      if (badCells === 0) {
        const totalWords = text.replace(bandRe, " ").split(/\s+/).filter((w) => w && !/^\d/.test(w) && w.length > 1).length;
        const avg = totalWords / rubricMatches.length;
        if (avg < 15) badCells = rubricMatches.length;
      }
      if (badCells > 0) {
        defects.push({ key, bands: rubricMatches.length, badCells, sample: text.slice(0, 180) });
      }
    }
  }
  return { count: defects.length, defects };
}

function findOutlineCompletenessDefects(parsedResult, structure = null, termWeeks = 18) {
  const defects = [];
  const outlineLoopNames = [];
  if (structure) {
    for (const loop of structure.loops ?? []) {
      const name = String(loop?.name ?? "");
      const label = String(loop?.label ?? "");
      if (/outline|timeframe|course_outline/i.test(name) || (/outline/i.test(label) && /time/i.test(name))) {
        outlineLoopNames.push(loop.name);
      } else if ((loop.fields ?? []).some((f) => /time_frame/i.test(String(f?.name ?? ""))) && /outline/i.test(label)) {
        outlineLoopNames.push(loop.name);
      }
    }
    // Fallback: any loop with time_frame field when no explicit outline loop found but weekly matrix exists
    if (outlineLoopNames.length === 0) {
      for (const loop of structure.loops ?? []) {
        if ((loop.fields ?? []).some((f) => /time_frame/i.test(String(f?.name ?? "")))) {
          outlineLoopNames.push(loop.name);
        }
      }
    }
  } else {
    for (const k of Object.keys(parsedResult ?? {})) {
      if (/outline|timeframe/i.test(k)) outlineLoopNames.push(k);
    }
  }
  if (outlineLoopNames.length === 0) return { count: 0, defects };
  const finalWeek = Number(termWeeks) || 18;
  for (const key of outlineLoopNames) {
    const rows = parsedResult?.[key];
    let combined = "";
    if (Array.isArray(rows)) combined = rows.map((r) => Object.values(r ?? {}).join(" ")).join(" ");
    else combined = collectStrings(parsedResult[key]).join(" ");
    const hasWeek1 = /Week\s*1\b/i.test(combined);
    const hasFinal = new RegExp(`Week\\s*${finalWeek}\\b`, "i").test(combined) || new RegExp(`Weeks?\\s*\\d+\\s*[-–]\\s*${finalWeek}\\b`, "i").test(combined);
    const hasPercent = /%/.test(combined) || /\d+\s*%/.test(combined);
    const hasDefense = /defense|publication|prototype/i.test(combined);
    if (!hasWeek1 || !hasFinal || !hasPercent || !hasDefense) {
      defects.push({ key, hasWeek1, hasFinal, hasPercent, hasDefense, finalWeek, sample: combined.slice(0, 200) });
    }
  }
  return { count: defects.length, defects };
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

function buildQualityFeedback({ partialDefects = [], refStats = null, weightStats = null, vocabularyDefects = null, duplicateRefs = null, verbDuplicates = null, bareOutcomeCodes = null, artifactDefects = null, lpToolDefects = null, lpRefDefects = null, rubricProseDefects = null, outlineDefects = null }) {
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

  if (artifactDefects && artifactDefects.count > 0) {
    const detail = artifactDefects.defects.slice(0, 3).map((d) => `"${d.key}" row ${d.rowIndex} ("${d.text}")`).join("; ");
    parts.push(
      `ARTIFACT-ANCHORED INDICATORS: ${artifactDefects.count} indicator cell(s) lack a concrete artifact/threshold. Each CI/PI MUST contain at least one of: digit+%, "Chapter", "client", "prototype", "SMART", or artifact noun (e.g., Chapter 3-4, SMART 100%, bug-free %, client-validated, prototype %). Examples: ${detail}. Anchor each indicator to a verifiable artifact with quantifier.`,
    );
  }

  if (lpToolDefects && lpToolDefects.count > 0) {
    const detail = lpToolDefects.defects.slice(0, 3).map((d) => `"${d.key}" row ${d.rowIndex} (hits=${d.hits})`).join("; ");
    parts.push(
      `LEARNING PLAN TOOL-NOUN GUARD: ${lpToolDefects.count} LP row(s) list fewer than 2 distinct teaching methods/tools. Each non-CARE row MUST list ≥2 distinct tools/methods from the institutional toolkit: Lecture, LeOnS, Turnitin, Buzz Session, Real-Time Consultation, Case Analysis, Hands-on, Group Discussion, etc. — avoid repeating the same 2 across rows. Failures: ${detail}.`,
    );
  }

  if (lpRefDefects && lpRefDefects.count > 0) {
    const detail = lpRefDefects.defects.slice(0, 3).map((d) => `"${d.key}" row ${d.rowIndex}`).join("; ");
    parts.push(
      `LEARNING PLAN REFERENCES: ${lpRefDefects.count} LP non-CARE row(s) lack an Author Year citation. Every non-CARE row (row_type != "care_week" and topic not containing "CARE") MUST include a reference with Author + 4-digit year (e.g., "O'Regan 2021") in the references field. Failures: ${detail}. CARE rows are exempt.`,
    );
  }

  if (rubricProseDefects && rubricProseDefects.count > 0) {
    const detail = rubricProseDefects.defects.slice(0, 2).map((d) => `"${d.key}" ${d.bands} bands, ${d.badCells} short cells (<15w) sample: "${(d.sample ?? "").slice(0, 120).replace(/"/g, "'")}"`).join("; ");
    parts.push(
      `RUBRIC PROSE FENCE: ${rubricProseDefects.count} rubric section(s) have band descriptors that are numeric-only or under 15 words. COUNT YOUR WORDS — EVERY band cell (e.g., 18-20) MUST contain a 15-30 word observable behavior sentence in addition to the numeric range (target 18-22 words, MINIMUM 15). Expand each short band to at least 15 words of observable behavior describing what the learner does. Failures: ${detail}. Rewrite each scale point as "18-20: 15-30 word observable behavior sentence (count: 18-22 words)". Example 18w: "18-20: All algorithms run without errors and produce correct outputs for 100% of test cases demonstrating mastery of complexity analysis."`,
    );
  }

  if (outlineDefects && outlineDefects.count > 0) {
    const detail = outlineDefects.defects.map((d) => `"${d.key}" Week1=${d.hasWeek1} FinalWeek${d.finalWeek}=${d.hasFinal} %= ${d.hasPercent} defense=${d.hasDefense}`).join("; ");
    parts.push(
      `OUTLINE COMPLETENESS FENCE: outline does not span Week 1 to final_week with summative markers. Required: Week 1 through Week ${outlineDefects.defects[0]?.finalWeek ?? 18} with % completion markers (80% Prototype, 100% Prototype) and Final Defense/Publication milestones in final weeks. Failures: ${detail}. Ensure outline includes 80% Prototype, 100% Prototype, Final Defense, Publication tokens and % signs.`,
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
  findIndicatorArtifactDefects,
  findLearningPlanToolDefects,
  findLearningPlanReferenceDefects,
  findRubricProseDefects,
  findOutlineCompletenessDefects,
  buildQualityFeedback,
};
