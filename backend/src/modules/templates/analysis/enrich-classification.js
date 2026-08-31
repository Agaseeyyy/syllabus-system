"use strict";

const { isTrueColumnHeaderRow } = require("../structure/field-helpers");

/**
 * Normalizes field names into snake_case.
 */
function normalizeName(value) {
  return String(value ?? "")
    .trim()
    .replace(/[/(](s|es)[/)]?/gi, "$1")
    .replace(/[’\x27]s\b/gi, "")
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_")
    .toLowerCase();
}

function uniqueFieldName(existingNames, baseName) {
  let name = baseName || "field";
  let index = 2;
  while (existingNames.includes(name)) {
    name = `${baseName}_${index}`;
    index += 1;
  }
  return name;
}

// Words kept lowercase in Title Case. Only meaningful mid-label ("for", "&");
// the first word is always capitalized regardless.
const TITLE_CASE_CONNECTORS = new Set([
  "a", "an", "and", "as", "at", "but", "by", "for", "in", "nor", "of",
  "on", "or", "so", "the", "to", "up", "yet",
]);

// Fallback acronym set for reconstructing labels the LLM emitted fully
// ALL-CAPS (no casing signal to trust). Acronyms the LLM emits correctly in a
// mixed-case label are preserved regardless of this list (see toTitleCaseLabel).
const TITLE_CASE_ACRONYMS = new Set(["sdg", "tla", "po", "co", "pi", "ci", "it", "cs", "ai"]);

// Roman-numeral prefixes ("IX.") are section markers, not words — preserve them.
const ROMAN_TOKEN = /^(M{0,4}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3}))$/i;

/**
 * Deterministic Title Case for field labels.
 *
 * Why this exists: labels flow from the LLM, which copies the template's raw
 * cell text (ALL-CAPS "COURSE DESCRIPTION", mixed "contact Hours for lec & lab").
 * A deterministic pass here guarantees consistent casing regardless of the LLM
 * or template, so the Global Fields UI and every downstream consumer render the
 * same label.
 *
 * Acronym handling is trust-based: in a label that is NOT fully ALL-CAPS, any
 * all-uppercase token (2+ chars) was deliberately emitted by the LLM as an
 * acronym (the prompt requires Title Case with preserved acronyms), so it is
 * kept verbatim — no acronym allowlist. The allowlist is only the fallback for
 * fully ALL-CAPS labels, where there is no casing signal to trust.
 *
 * @param {string|null|undefined} value - Raw label.
 * @returns {string|null|undefined} Title-cased label (unchanged when null/empty).
 * @example
 *   toTitleCaseLabel("PRE/CO-REQUISITE/S") // "Pre/Co-Requisite/s"
 *   toTitleCaseLabel("INSTRUCTOR'S EMAIL ADDRESS") // "Instructor's Email Address"
 *   toTitleCaseLabel("MST Provision") // "MST Provision" (LLM-emitted acronym kept)
 *   toTitleCaseLabel("SDG/S FOCUS") // "SDG/s Focus"
 * Edge cases: possessive "s" and plural markers ("/s", "(s)") are always
 * lowercase; a trailing connector word is capitalized ("Prepared By").
 */
function toTitleCaseLabel(value) {
  if (value == null) return value;
  const s = String(value).trim();
  if (!s) return s;
  const labelIsAllCaps = s === s.toUpperCase();
  // Normalize possessive apostrophe so the following word ("s") lowercases.
  const withoutPossessive = s.replace(/([A-Za-z]+)(['’])/g, (m, w, ap) => `${w.toLowerCase()}${ap}`);
  return withoutPossessive
    .replace(/[A-Za-z]+/g, (word, offset, whole) => {
      const lower = word.toLowerCase();
      const prev = whole[offset - 1] || "";
      const next = whole[offset + word.length] || "";
      const isLastWord = /^\s*$/.test(whole.slice(offset + word.length));
      // Possessive "s" and plural markers ("/S", "(S)") are not acronyms.
      const isPossessiveS = prev === "'" || prev === "’";
      const isPluralMarker = prev === "(" || prev === "/";
      if (isPossessiveS && lower === "s") return "s";
      if (isPluralMarker && lower === "s") return "s";
      if (ROMAN_TOKEN.test(word)) return word.toUpperCase();
      if (isLastWord && TITLE_CASE_CONNECTORS.has(lower)) return word.charAt(0).toUpperCase() + lower.slice(1);
      if (!labelIsAllCaps && /^[A-Z]{2,}$/.test(word)) return word;
      // Standalone acronym: bounded by whitespace/paren/edge, not joined by "-" or "/".
      const standalone = !/[A-Za-z-]/.test(prev) && !/[A-Za-z-]/.test(next);
      if (standalone && TITLE_CASE_ACRONYMS.has(lower)) return lower.toUpperCase();
      if (TITLE_CASE_CONNECTORS.has(lower)) return lower;
      return word.charAt(0).toUpperCase() + lower.slice(1);
    })
    .trim();
}

function cleanupLockedText(value) {
  return String(value ?? "")
    .replace(/\{[#/]?[\w]+\}/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Enriches and normalizes the AI-generated template classification:
 * 1. Normalizes variable & loop field names.
 * 2. Prunes duplicate variables and loop variables.
 * 3. Discovers and attaches form table coordinates (Course Information table cells).
 * 4. Calibrates prototype table row indices.
 * 5. Hydrates sample default rows for table loops.
 */

// ─── aiConfig normalization (ported from normalize-classification.js / docx/structure.js) ───
function normalizedAiKey(name) {
  return String(name ?? "").toLowerCase().replace(/[\s_-]/g, "");
}
function isCourseInfoVariableName(name) {
  const key = normalizedAiKey(name);
  const fixedExact = new Set([
    "coursetitle", "title", "coursecode", "code", "units", "semester",
    "academicyear", "yearlevel", "programname", "curriculumname",
    "instructorname", "institutionname", "departmentname",
    "laboratorysupervisor",
  ]);
  if (fixedExact.has(key)) return true;
  if (key.includes("course") && key.includes("code")) return true;
  if (key.includes("course") && key.includes("title")) return true;
  return false;
}
function normalizeAiConfig(aiConfig, locked, name, isLoop) {
  if (aiConfig && typeof aiConfig.enabled === "boolean") {
    return {
      enabled: Boolean(aiConfig.enabled),
      promptHint: typeof aiConfig.promptHint === "string" ? aiConfig.promptHint : undefined,
      dependsOn: Array.isArray(aiConfig.dependsOn) ? aiConfig.dependsOn.map(String) : undefined,
    };
  }
  if (!isLoop && locked) return { enabled: false };
  if (!isLoop && isCourseInfoVariableName(name)) return { enabled: false };
  return { enabled: true };
}

function enrichClassification(result, semanticStructure) {
  if (!result || typeof result !== "object") return result;

  // 1. Normalize variable and loop names
  result.variables = (result.variables ?? []).map((v) => ({
    ...v,
    name: normalizeName(v.name),
    label: toTitleCaseLabel(v.label || v.name),
    locked: Boolean(v.locked),
    aiConfig: normalizeAiConfig(v.aiConfig, Boolean(v.locked), v.name, false),
    // The prompt emits sectionTitle as a top-level key; the UI reads it from
    // source.sectionTitle — copy it across so Global Fields can group by section.
    source: {
      ...(v.source ?? {}),
      ...(v.sectionTitle ? { sectionTitle: v.sectionTitle } : {}),
    },
  }));

  // Loops: the prompt emits the containing heading under the top-level `section`
  // key; surface it as source.sectionTitle so the UI can group loops by section.
  result.loops = (result.loops ?? []).map((loop) => ({
    ...loop,
    name: normalizeName(loop.name),
    label: toTitleCaseLabel(loop.label || loop.name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())),
    fields: (loop.fields ?? []).map((f) => ({
      ...f,
      name: normalizeName(f.name),
      label: toTitleCaseLabel(f.label || f.name),
      locked: Boolean(f.locked),
    })),
    aiConfig: normalizeAiConfig(loop.aiConfig, false, loop.name, true),
    source: {
      ...(loop.source ?? {}),
      ...(loop.section ? { sectionTitle: loop.section } : {}),
    },
  }));

  // 2. Prune duplicates
  pruneDuplicateLoops(result);
  pruneDuplicateLoopVariables(result);
  pruneDuplicateVariables(result);
  pruneOverlappingVariables(result, semanticStructure);
  resolveDuplicateVariableNames(result);

  // 3. Attach coordinates and defaults
  sanitizeTableVariables(result, semanticStructure);
  detectAndConfigureMatrixTables(result, semanticStructure);
  correctTemplateRowIndices(result, semanticStructure);
  addMissedTableVariables(result, semanticStructure);
  addMissedParagraphVariables(result, semanticStructure);
  resolveParagraphVariableSpans(result, semanticStructure);
  discoverUnclassifiedSections(result, semanticStructure);
  convertTableVariablesToLoops(result, semanticStructure);
  normalizeTableRangeVariables(result, semanticStructure);
  dedupeOverlappingLoops(result);
  validateLoopFieldCells(result, semanticStructure);
  splitOutcomeMatrixHalves(result, semanticStructure);
  applyReplaceableRegions(result, semanticStructure);
  classifyAssessmentRubricRegion(result, semanticStructure);
  attachCanonicalSectionTitles(result, semanticStructure);
  hydrateLoopDefaults(result, semanticStructure);
  addSignatureVariables(result, semanticStructure);
  autoMapUnmappedTables(result, semanticStructure);
  propagateSectionTitlesWithinBlocks(result);
  mergeRegionVariablesByAnchor(result, semanticStructure);
  normalizeLabelCase(result);
  deriveSectionOrderAndSections(result, semanticStructure);

  return result;
}

/**
 * Applies toTitleCaseLabel to every variable, loop, and loop-field label.
 * Runs near the end of enrichment because earlier steps (missed table/paragraph
 * vars, signatures, discovered sections, regions) keep appending variables, and
 * each of those needs the same deterministic casing.
 */
function normalizeLabelCase(result) {
  for (const v of result.variables ?? []) {
    v.label = toTitleCaseLabel(v.label || v.name);
  }
  for (const l of result.loops ?? []) {
    l.label = toTitleCaseLabel(l.label || l.name.replace(/_/g, " "));
    for (const f of l.fields ?? []) {
      f.label = toTitleCaseLabel(f.label || f.name);
    }
  }
}

/**
 * Detects a NUMBERED outline heading — roman-numeral ("IX. COURSE ASSESSMENT...")
 * or Arabic ("1. Course information", "2) Grading") — so sections can carry
 * their template numbering. Body-prose numbered list items are excluded both by
 * length (a heading is short) and by trailing period (a sentence ends in ".").
 * Generic prefix detection only; it never matches specific section text, so it
 * survives template revisions that add/remove/rename sections.
 *
 * @param {string|null|undefined} text
 * @returns {boolean}
 */
function isNumberedOutlineHeading(text) {
  if (!text) return false;
  const t = text.trim();
  let rest = null;

  const roman = t.match(/^((?:M{0,4}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3}))[\.\)\s]+)(.+)$/i);
  if (roman && /^[IVXLCDM]+[\.\)]/i.test(roman[1].trim())) {
    rest = roman[2];
  } else {
    const arabic = t.match(/^([0-9]+)[\.\)]\s+(.+)$/);
    if (arabic) rest = arabic[2];
  }

  if (rest == null || !rest.trim()) return false;
  if (rest.length > 80) return false;
  if (/[.]$/.test(rest.trim())) return false;
  return true;
}

/**
 * Labels every variable/loop with the VERBATIM text of its containing NUMBERED
 * section heading (e.g. "III. REFERENCES"). The LLM strips numbering from its
 * sectionTitle, so this overrides it — the group then both carries the
 * template's own numbering and reflects the template's structure. Un-numbered
 * groups (Course Information, Title Page, Signatures) keep their LLM labels.
 */
function attachCanonicalSectionTitles(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const orderIndex = new Map(sections.map((s, i) => [s.blockId, i]));
  const posOf = (source) => {
    const ids = [source?.blockId, source?.endBlockId, source?.tableBlockId];
    let best = Number.MAX_SAFE_INTEGER;
    for (const id of ids) {
      if (id == null) continue;
      const i = orderIndex.get(id);
      if (i != null && i < best) best = i;
    }
    return best;
  };

  const headings = [];
  for (let i = 0; i < sections.length; i += 1) {
    const s = sections[i];
    if (s?.type !== "paragraph") continue;
    const txt = String(s.fullText ?? s.text ?? "").trim();
    if (isNumberedOutlineHeading(txt)) headings.push({ i, text: txt });
  }

  const headingAt = (pos) => {
    let best = null;
    for (const h of headings) {
      if (h.i <= pos) best = h;
      else break;
    }
    return best;
  };

  const apply = (item) => {
    const pos = posOf(item.source);
    if (pos === Number.MAX_SAFE_INTEGER) return;
    const h = headingAt(pos);
    if (h) item.source = { ...(item.source ?? {}), sectionTitle: h.text };
  };

  for (const v of result.variables ?? []) apply(v);
  for (const l of result.loops ?? []) apply(l);
}

/**
 * Document-order metadata for downstream consumers (syllabus AI generation):
 * - sectionOrder: variable/loop names sorted by their anchor block position
 * - sections: one entry per sectionTitle group + per loop (derived FROM the
 *   classification — single source of truth, never hand-maintained)
 * Also re-sorts the actual `result.variables` / `result.loops` arrays by
 * document position, because the Global Fields UI groups by `sectionTitle` in
 * array insertion order — reordering the arrays makes the rendered group order
 * follow the template instead of the LLM's emission order.
 */
function deriveSectionOrderAndSections(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const orderIndex = new Map(sections.map((s, i) => [s.blockId, i]));
  const posOf = (source) => {
    const ids = [source?.blockId, source?.endBlockId, source?.tableBlockId];
    let best = Number.MAX_SAFE_INTEGER;
    for (const id of ids) {
      if (id == null) continue;
      const i = orderIndex.get(id);
      if (i != null && i < best) best = i;
    }
    return best;
  };
  const byPos = (a, b) => posOf(a.source) - posOf(b.source);
  result.variables = [...(result.variables ?? [])].sort(byPos);
  result.loops = [...(result.loops ?? [])].sort(byPos);

  const entries = [
    ...(result.variables ?? []).map((v) => ({ kind: "variable", name: v.name, label: v.label, pos: posOf(v.source), sectionTitle: v.source?.sectionTitle, aiConfig: v.aiConfig })),
    ...(result.loops ?? []).map((l) => ({ kind: "loop", name: l.name, label: l.label, pos: posOf(l.source), sectionTitle: l.source?.sectionTitle ?? l.label, aiConfig: l.aiConfig })),
  ].sort((a, b) => a.pos - b.pos);
  result.sectionOrder = entries.map((e) => e.name);
  result.sections = entries.map((e) => ({
    id: e.name,
    label: e.sectionTitle || e.label || e.name,
    kind: e.kind,
    aiConfig: e.aiConfig ?? { enabled: true },
  }));
}

function pruneDuplicateLoops(result) {
  const seen = new Set();
  result.loops = (result.loops ?? []).filter((loop) => {
    if (!loop?.name || seen.has(loop.name)) return false;
    seen.add(loop.name);
    return true;
  });
}

function pruneDuplicateLoopVariables(result) {
  const loopFieldNames = new Set(
    (result.loops ?? []).flatMap((loop) =>
      (loop.fields ?? []).map((field) => field.name),
    ),
  );
  result.variables = (result.variables ?? []).filter(
    (variable) => !loopFieldNames.has(variable.name),
  );
}

function pruneDuplicateVariables(result) {
  const seen = new Set();
  result.variables = (result.variables ?? []).filter((variable) => {
    const key = [
      variable.name,
      variable.source?.blockId ?? "",
      variable.source?.rowIndex ?? "",
      variable.source?.cellIndex ?? "",
    ].join(":");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function resolveDuplicateVariableNames(result) {
  const seen = {};
  const resolved = [];
  for (const variable of result.variables ?? []) {
    if (!seen[variable.name]) {
      seen[variable.name] = 1;
      resolved.push({ ...variable });
    } else {
      seen[variable.name] += 1;
      resolved.push({
        ...variable,
        name: `${variable.name}_${seen[variable.name]}`,
      });
    }
  }
  result.variables = resolved;
}

function sanitizeTableVariables(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const validVars = [];

  for (const v of result.variables ?? []) {
    if (!v.source?.blockId?.startsWith("tbl_") || !Number.isInteger(v.source.rowIndex)) {
      validVars.push(v);
      continue;
    }

    const table = sections.find((s) => s.blockId === v.source.blockId);
    if (!table || !Array.isArray(table.fullRows)) {
      validVars.push(v);
      continue;
    }

    const row = table.fullRows[v.source.rowIndex];
    if (!Array.isArray(row)) {
      validVars.push(v);
      continue;
    }

    const cellIdx = v.source.cellIndex ?? 0;
    const cellText = String(row[cellIdx] ?? "").trim();

    // Check if targeted cell is a label cell (ends with :, starts with item prefix A., B., etc., or is followed by :)
    const hasColonInRow = row.some((c, i) => i >= cellIdx && String(c ?? "").trim() === ":");
    const isLabel =
      cellText.endsWith(":") ||
      /^[A-Z0-9IVXLCDM]+[\.\)]\s+[A-Za-z]/i.test(cellText) ||
      (hasColonInRow && cellIdx === 0);

    if (isLabel) {
      // Find the value cell in this row (after the colon :)
      const colonIdx = row.findIndex((c) => String(c ?? "").trim() === ":");
      let valueIdx = -1;
      if (colonIdx !== -1) {
        for (let i = colonIdx + 1; i < row.length; i++) {
          if (String(row[i] ?? "").trim().length > 0 && String(row[i] ?? "").trim() !== ":") {
            valueIdx = i;
            break;
          }
        }
      }

      // If variable is course_description or multi-line prose, it shouldn't target a single-line KV row
      if (v.name.includes("description") && row.length > 2 && colonIdx !== -1) {
        // Drop bad course_description pointing to single-line KV row so addMissedTableVariables can map row 12
        continue;
      }

      if (valueIdx !== -1) {
        v.source.cellIndex = valueIdx;
        validVars.push(v);
      } else {
        // Drop variable targeting label cell with no value
        continue;
      }
    } else {
      validVars.push(v);
    }
  }

  result.variables = validVars;
}

function detectAndConfigureMatrixTables(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];

  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) continue;
    const table = sections.find((s) => s.blockId === tableBlockId);
    if (!table || table.cols !== 4 || !Array.isArray(table.fullRows) || table.fullRows.length < 4) continue;

    const row0 = table.fullRows[0] || [];
    const col0_0 = String(row0[0] || "").toLowerCase();
    const col2_0 = String(row0[2] || "").toLowerCase();
    const isMatrix =
      (col0_0.includes("program") || col0_0.includes("outcome")) &&
      (col2_0.includes("indicator") || col2_0.includes("program"));

    if (isMatrix) {
      loop.protectedColIndices = [0, 2];
      loop.source.templateRowIndex = 0;
      // Configure fields to target Col 1 (Outcome) and Col 3 (Indicator)
      loop.fields = [
        { name: "outcome", label: "Outcome (PO / CO)", cellIndex: 1, locked: false },
        { name: "indicator", label: "Indicator (PI / CI)", cellIndex: 3, locked: false },
      ];
    }
  }
}

function correctTemplateRowIndices(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];

  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId || !Number.isInteger(loop.source?.templateRowIndex)) continue;

    const table = sections.find((s) => s.blockId === tableBlockId);
    if (!table) continue;

    const rows = table.fullRows ?? table.cellPreview ?? [];
    if (rows.length === 0) continue;

    const minDataRowIdx = (table.headerRowIndex ?? 0) + 1;
    let idx = Math.max(loop.source.templateRowIndex, minDataRowIdx);

    while (idx < rows.length - 1) {
      const row = rows[idx];
      if (!Array.isArray(row)) break;

      const nonEmpty = row.filter((c) => String(c ?? "").trim().length > 0);
      const isTitleBanner =
        nonEmpty.length <= 1 &&
        Math.max(0, ...nonEmpty.map((c) => String(c ?? "").trim().length)) > 20;
      const isHeader = isTrueColumnHeaderRow(row);

      if (isTitleBanner || isHeader) {
        idx++;
        continue;
      }
      break;
    }

    if (idx !== loop.source.templateRowIndex) {
      loop.source.templateRowIndex = idx;
    }
  }
}

function cleanFormLabel(raw) {
  return String(raw ?? "")
    .replace(/^[A-Z0-9IVXLCDM]+[\.\)]\s*/i, "") // strip leading "A.", "B.", "I.", "1."
    .replace(/[\t\r\n]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/:+$/, "")
    .trim();
}

function addMissedTableVariables(result, semanticStructure) {
  const loopTables = new Set(
    (result.loops ?? []).map((l) => l.source?.tableBlockId).filter(Boolean),
  );
  const sections = semanticStructure?.sections ?? [];
  const existingSources = new Set(
    (result.variables ?? [])
      .map((v) => v.source)
      .filter(Boolean)
      .map((s) => `${s.blockId}:${s.rowIndex}:${s.cellIndex}`),
  );

  const additions = [];
  const addVariable = (label, blockId, rowIndex, cellIndex, cellEndIndex) => {
    const key = `${blockId}:${rowIndex}:${cellIndex}`;
    if (existingSources.has(key)) return;
    existingSources.add(key);

    const name = uniqueFieldName(
      [...(result.variables ?? []), ...additions].map((v) => v.name),
      normalizeName(label),
    );

    additions.push({
      name,
      label,
      locked: false,
      richText: true,
      source: {
        blockId,
        rowIndex,
        cellIndex,
        ...(Number.isInteger(cellEndIndex) && cellEndIndex > cellIndex
          ? { cellEndIndex }
          : {}),
      },
      reason: "Detected label/value cell in form table.",
    });
  };

  for (const section of sections) {
    if (section.type !== "table" || loopTables.has(section.blockId)) continue;
    const rows = section.fullRows ?? section.cellPreview ?? [];

    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      if (!Array.isArray(row)) continue;

      const nonEmpty = row
        .map((cell, index) => ({ text: String(cell ?? "").trim(), index }))
        .filter((cell) => cell.text.length > 0);
      if (nonEmpty.length < 2) continue;

      let colonIndex = nonEmpty.findIndex((cell) => cell.text === ":");
      if (colonIndex === -1) {
        colonIndex = nonEmpty.findIndex((cell) => cell.text.endsWith(":"));
      }
      if (colonIndex <= 0) continue;

      const labelCell = nonEmpty[colonIndex - 1];
      const rawLabel = labelCell.text;
      const cleanLabel = cleanFormLabel(rawLabel);
      if (!cleanLabel || cleanLabel.length > 60) continue;

      const valueCells = nonEmpty.slice(colonIndex + 1).filter((c) => c.text !== ":");
      if (valueCells.length > 0) {
        const cellIndex = valueCells[0].index;
        const cellEndIndex = valueCells[valueCells.length - 1].index;
        addVariable(
          cleanLabel,
          section.blockId,
          rowIndex,
          cellIndex,
          cellEndIndex > cellIndex ? cellEndIndex : undefined,
        );
      } else {
        // Subsequent row block (e.g. Course Description)
        const nextRow = rows[rowIndex + 1];
        if (Array.isArray(nextRow)) {
          const nextNonEmpty = nextRow
            .map((cell, index) => ({ text: String(cell ?? "").trim(), index }))
            .filter((cell) => cell.text.length > 0);
          if (nextNonEmpty.length === 1 && nextNonEmpty[0].text.length > 20) {
            addVariable(cleanLabel, section.blockId, rowIndex + 1, nextNonEmpty[0].index, undefined);
          }
        }
      }
    }
  }

  if (additions.length > 0) {
    result.variables = [...(result.variables ?? []), ...additions];
  }
}

function addMissedParagraphVariables(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const firstTable = sections.find((s) => s.type === "table");
  const firstTablePos = firstTable ? firstTable.position : Infinity;

  const existingSources = new Set(
    (result.variables ?? [])
      .map((v) => v.source?.blockId)
      .filter(Boolean),
  );

  const additions = [];
  for (const section of sections) {
    if (section.type !== "paragraph") continue;
    if (section.position >= firstTablePos) break;
    if (existingSources.has(section.blockId)) continue;

    const text = String(section.fullText ?? "").trim();
    const match = text.match(/^([A-Z0-9IVXLCDM\.\t\s\-]+?)\s*:\s+(.+)$/i);
    if (!match) continue;

    const rawLabel = match[1].trim();
    const cleanLabel = cleanFormLabel(rawLabel);
    if (!cleanLabel || cleanLabel.length > 50) continue;

    const name = uniqueFieldName(
      [...(result.variables ?? []), ...additions].map((v) => v.name),
      normalizeName(cleanLabel),
    );

    existingSources.add(section.blockId);
    additions.push({
      name,
      label: cleanLabel,
      locked: false,
      richText: true,
      source: { blockId: section.blockId },
      reason: "Detected inline label:value paragraph.",
    });
  }

  if (additions.length > 0) {
    result.variables = [...(result.variables ?? []), ...additions];
  }
}

const ROMAN_SECTION_REGEX = /^(X{0,3})(IX|IV|V?I{1,3})[\.\)]\s+[A-Z]/i;

function isMajorSectionHeading(text) {
  if (!text) return false;
  const t = text.trim();
  if (ROMAN_SECTION_REGEX.test(t)) return true;
  if (/^[A-Z\s\-]{4,}$/.test(t) && t.length <= 60 && !/^\d/.test(t)) return true;
  return false;
}

function cleanHeadingLabel(text) {
  return String(text ?? "")
    .replace(/^(X{0,3})(IX|IV|V?I{1,3})[\.\)]\s*/i, "")
    .replace(/^[A-Z0-9IVXLCDM]+[\.\)]\s*/i, "")
    .replace(/[\t\r\n]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/:+$/, "")
    .trim();
}

function isSingleKeyValueParagraph(text) {
  if (!text) return false;
  const t = text.trim();
  return /^([A-Z0-9IVXLCDM\.\t\s\-]+?)\s*:\s*(.+)$/i.test(t);
}

/**
 * For all paragraph-based variables (AI suggested or discovered), dynamically resolves
 * the full paragraph span (endBlockId) by scanning to the next section heading, table,
 * or subsequent mapped variable/key-value field.
 */
function resolveParagraphVariableSpans(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const mappedBlockIds = new Set(
    (result.variables ?? []).map((v) => v.source?.blockId).filter(Boolean),
  );

  for (const v of result.variables ?? []) {
    // Only process paragraph-level variables that do not already have an endBlockId
    if (!v.source?.blockId || v.source?.endBlockId || Number.isInteger(v.source?.rowIndex)) continue;
    const startIdx = sections.findIndex((s) => s.blockId === v.source.blockId);
    if (startIdx === -1 || sections[startIdx]?.type !== "paragraph") continue;

    const startText = String(sections[startIdx].fullText ?? "").trim();
    if (isSingleKeyValueParagraph(startText)) {
      // Single key-value paragraph (e.g. "Course Code : ITEC 101") does not span
      continue;
    }

    let endIdx = startIdx;
    while (endIdx + 1 < sections.length) {
      const next = sections[endIdx + 1];
      if (next.type === "table") break;
      if (mappedBlockIds.has(next.blockId)) break;
      const nextText = String(next.fullText ?? "").trim();
      if (isMajorSectionHeading(nextText)) break;
      if (isSingleKeyValueParagraph(nextText)) break;
      if (/^(prepared|reviewed|approved)\s*:/i.test(nextText)) break;
      endIdx++;
    }

    if (endIdx > startIdx) {
      v.source.endBlockId = sections[endIdx].blockId;
    }
  }
}

/**
 * Dynamically discovers unclassified major sections (such as References, CQI, Policies)
 * and registers them as multi-paragraph variables using the template's actual heading text.
 */
function discoverUnclassifiedSections(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const existingNames = new Set((result.variables ?? []).map((v) => v.name));

  const coveredBlocks = new Set();
  (result.variables ?? []).forEach((v) => {
    if (v.source?.blockId) {
      coveredBlocks.add(v.source.blockId);
      if (v.source?.endBlockId) {
        coveredBlocks.add(v.source.endBlockId);
        const startIdx = sections.findIndex(s => s.blockId === v.source.blockId);
        const endIdx = sections.findIndex(s => s.blockId === v.source.endBlockId);
        if (startIdx !== -1 && endIdx !== -1) {
          for (let i = startIdx; i <= endIdx; i++) coveredBlocks.add(sections[i].blockId);
        }
      }
    }
  });
  (result.loops ?? []).forEach((l) => {
    if (l.source?.tableBlockId) coveredBlocks.add(l.source.tableBlockId);
  });
  (result.removeBlocks ?? []).forEach(b => coveredBlocks.add(b));

  const headings = [];
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    if (s.type === "paragraph" && isMajorSectionHeading(s.fullText)) {
      headings.push({ index: i, text: s.fullText, blockId: s.blockId });
    }
  }

  const additions = [];

  for (let idx = 0; idx < headings.length; idx++) {
    const h = headings[idx];
    const nextH = headings[idx + 1];
    const endIndex = nextH ? nextH.index - 1 : sections.length - 1;
    const body = sections.slice(h.index + 1, endIndex + 1);

    const tables = body.filter((s) => s.type === "table");
    const paragraphs = body.filter(
      (s) =>
        s.type === "paragraph" &&
        !/^(prepared|reviewed|approved)\s*:/i.test(String(s.fullText ?? "").trim()),
    );

    const label = cleanHeadingLabel(h.text);
    if (!label || label.length < 3) continue;
    if (label.toUpperCase() === "SYLLABUS") continue; // Skip main doc header

    // Check if any block in this section's body is already mapped to a loop or variable
    const isAlreadyCovered = body.some((b) => coveredBlocks.has(b.blockId));
    if (!isAlreadyCovered && paragraphs.length > 0 && tables.length === 0) {
      const startBlockId = paragraphs[0].blockId;
      const endBlockId = paragraphs[paragraphs.length - 1].blockId;
      const normalizedLabel = label.toLowerCase().trim();
      const labelExists = [...(result.variables ?? []), ...additions].some(v => String(v.label).toLowerCase().trim() === normalizedLabel);
      if (labelExists) continue;
      const name = uniqueFieldName(
        [...(result.variables ?? []), ...additions].map((v) => v.name),
        normalizeName(label),
      );

      if (!existingNames.has(name)) {
        existingNames.add(name);
        additions.push({
          name,
          label,
          locked: false,
          richText: true,
          source: {
            blockId: startBlockId,
            ...(endBlockId !== startBlockId ? { endBlockId } : {}),
            sectionTitle: h.text,
          },
          reason: `Dynamically detected unclassified section "${label}".`,
        });
      }
    }
  }

  if (additions.length > 0) {
    result.variables = [...(result.variables ?? []), ...additions];
  }
}

function convertTableVariablesToLoops(result, semanticStructure) {
  const remainingVars = [];
  for (const v of result.variables ?? []) {
    // Check if variable points to a whole table without specific cell (e.g., {blockId: "tbl_6"})
    if (v.source?.blockId?.startsWith("tbl_") && !Number.isInteger(v.source.rowIndex) && !v.source.endBlockId) {
      const tbl = (semanticStructure.sections ?? []).find(s => s.blockId === v.source.blockId);
      // Only convert if table is repeatable (has >2 rows) and not already marked for removal
      const isRemoved = (result.removeBlocks ?? []).includes(v.source.blockId);
      if (tbl && !isRemoved && tbl.rows > 2 && tbl.cols >= 2) {
        const header = tbl.headerTexts || [];
        // If headerTexts look like rubric headers, don't convert (leave as variable or remove)
        const lowerHeaders = header.map(h => String(h).toLowerCase());
        const isRubricHeader = lowerHeaders.some(h => h.includes("rubric"));
        if (isRubricHeader) {
          remainingVars.push(v);
          continue;
        }
        // Create fields from headerTexts, mapping each column
        const fields = [];
        const existingNames = new Set();
        for (let c = 0; c < header.length; c++) {
          const raw = header[c];
          if (!String(raw).trim()) continue;
          const base = normalizeName(raw) || `field_${c}`;
          const unique = uniqueFieldName([...fields.map(f=>f.name), ...existingNames], base);
          fields.push({ name: unique, label: raw.trim(), cellIndex: c });
        }
        // Fallback if headerTexts empty or single column but table has multiple cols: use generic col indices
        if (fields.length < 2 && tbl.cols >= 2) {
          for (let c = 0; c < tbl.cols; c++) {
            fields.push({ name: `field_${c}`, label: `Column ${c+1}`, cellIndex: c });
          }
        }
        if (fields.length >= 2) {
          // Preserve grading_system special case: 2 cols should be criteria/percentage
          result.loops.push({
            name: v.name,
            label: v.label,
            source: { tableBlockId: v.source.blockId, templateRowIndex: 1 },
            fields,
            reason: "Converted whole-table variable to loop (repeatable table with header row)",
          });
          continue; // don't keep as variable
        }
      }
    }
    remainingVars.push(v);
  }
  result.variables = remainingVars;
}

function normalizeTableRangeVariables(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const newVariables = [];
  const tablesToRemove = new Set(result.removeBlocks || []);
  
  for (const v of result.variables ?? []) {
    // Handle both tbl->tbl and p->tbl ranges (e.g., p_34->tbl_11 for assessment measures)
    const isTableRange = (v.source?.blockId?.startsWith("tbl_") && v.source?.endBlockId?.startsWith("tbl_")) ||
                         (v.source?.blockId?.startsWith("p_") && v.source?.endBlockId?.startsWith("tbl_"));
    if (isTableRange) {
      const startIdx = sections.findIndex(s => s.blockId === v.source.blockId);
      const endIdx = sections.findIndex(s => s.blockId === v.source.endBlockId);
      if (startIdx !== -1 && endIdx !== -1) {
        for (let i = startIdx; i <= endIdx; i++) {
          if (sections[i].type === "table") tablesToRemove.add(sections[i].blockId);
        }
        // For p->tbl, keep the original paragraph as anchor (it's already the heading's location)
        // For tbl->tbl, find heading before start
        let anchorId = v.source.blockId;
        if (v.source.blockId.startsWith("tbl_")) {
          let headingIdx = -1;
          for (let i = startIdx - 1; i >= 0; i--) {
            if (sections[i].type === "paragraph" && isMajorSectionHeading(sections[i].fullText)) {
              headingIdx = i;
              break;
            }
          }
          let anchorIdx = headingIdx !== -1 ? headingIdx + 1 : startIdx;
          while (anchorIdx < sections.length && sections[anchorIdx].type === "table") anchorIdx++;
          if (anchorIdx !== -1 && sections[anchorIdx] && anchorIdx <= endIdx) anchorId = sections[anchorIdx].blockId;
          else if (headingIdx !== -1) anchorId = sections[headingIdx].blockId;
        }
        // Check duplicate anchor
        const existsAtAnchor = [...newVariables, ...result.variables].some(v2 => v2 !== v && v2.source?.blockId === anchorId);
        if (!existsAtAnchor) {
          newVariables.push({
            name: v.name,
            label: v.label,
            locked: v.locked,
            richText: true,
            source: { blockId: anchorId },
            reason: v.reason + " (converted from table range)",
          });
        } else {
          newVariables.push({
            ...v,
            source: { blockId: anchorId },
            reason: v.reason + " (converted)",
          });
        }
        continue;
      }
    }
    // Also handle variables that are whole-table without end (e.g., tbl_6) that were not converted to loops - keep as is for now
    newVariables.push(v);
  }
  result.variables = newVariables;
  if (tablesToRemove.size > 0) {
    result.removeBlocks = [...tablesToRemove];
  }
}

function autoMapUnmappedTables(result, semanticStructure) {
  const mappedTables = new Set([
    ...(result.loops ?? []).map((l) => l.source?.tableBlockId),
    ...(result.variables ?? []).filter((v) => v.source?.blockId?.startsWith("tbl_")).map((v) => v.source.blockId),
    ...(result.variables ?? []).filter((v) => v.source?.endBlockId?.startsWith("tbl_")).map((v) => v.source.endBlockId),
    ...(result.variables ?? []).flatMap((v) => v.source?.regionTables ?? []),
    ...(result.removeBlocks ?? []),
  ].filter(Boolean));

  for (const sec of semanticStructure.sections ?? []) {
    if (sec.type !== "table") continue;
    if (mappedTables.has(sec.blockId)) continue;
    if (Array.isArray(sec.geometry?.labelRegions) && sec.geometry.labelRegions.length > 0) continue;
    const hasVariableInBlock = (result.variables ?? []).some((v) => v.source?.blockId === sec.blockId);
    if (hasVariableInBlock) continue;

    // Find nearest preceding paragraph heading for title
    const secIdx = (semanticStructure.sections || []).findIndex((s) => s.blockId === sec.blockId);
    let headingTitle = "";
    for (let i = secIdx - 1; i >= 0; i--) {
      const s = semanticStructure.sections[i];
      if (s.type === "paragraph" && String(s.fullText || "").trim().length > 0) {
        const txt = String(s.fullText).trim();
        if (/^[IVXLCDM0-9]+[\.\)]/i.test(txt) || txt.length < 60) {
          headingTitle = txt;
          break;
        }
      }
    }

    const rawHeaders = Array.isArray(sec.headerTexts) && sec.headerTexts.length > 0
      ? sec.headerTexts
      : Array.from({ length: sec.cols || 2 }, (_, i) => `Column ${i + 1}`);

    const baseName = headingTitle
      ? headingTitle.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")
      : `table_${sec.blockId}`;
    const baseLabel = headingTitle || `Table (${sec.blockId})`;
    const defaultRowIndex = (sec.headerRowIndex ?? 0) + 1;

    result.loops = result.loops || [];
    result.loops.push({
      name: normalizeName(baseName) || `table_${sec.blockId}`,
      label: toTitleCaseLabel(baseLabel),
      source: {
        tableBlockId: sec.blockId,
        templateRowIndex: defaultRowIndex,
        sectionTitle: toTitleCaseLabel(baseLabel),
      },
      fields: rawHeaders.map((h, i) => ({
        name: normalizeName(h) || `col_${i + 1}`,
        label: toTitleCaseLabel(h) || `Column ${i + 1}`,
        cellIndex: i,
        locked: false,
      })),
      rendering: { rowMode: "repeat" },
      minRows: 1,
      maxRows: 10,
    });
    mappedTables.add(sec.blockId);
  }
}



/**
 * Materializes LLM-identified replaceable regions (instance-specific table
 * clusters, e.g. per-course rubrics) into an editable richText variable plus
 * removeBlocks entries. Structural only — the SEMANTIC decision (which tables
 * belong to the region, where the anchor is) comes from the LLM. When no LLM
 * regions exist, classifyAssessmentRubricRegion's heuristic fallback applies.
 */
function applyReplaceableRegions(result) {
  const regions = result.replaceableRegions;
  if (!Array.isArray(regions) || regions.length === 0) return;

  result.removeBlocks = result.removeBlocks || [];
  for (const region of regions) {
    if (!region || !region.anchorBlockId || !String(region.anchorBlockId).startsWith("p_")) continue;
    const tableIds = (Array.isArray(region.tableBlockIds) ? region.tableBlockIds : [])
      .filter((id) => String(id).startsWith("tbl_"));
    const paragraphIds = (Array.isArray(region.paragraphBlockIds) ? region.paragraphBlockIds : [])
      .filter((id) => String(id).startsWith("p_"));
    if (tableIds.length === 0 && paragraphIds.length === 0) continue;

    for (const tid of tableIds) {
      if (!result.removeBlocks.includes(tid)) result.removeBlocks.push(tid);
    }

    const name = String(region.variableName || "replaceable_region")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "replaceable_region";
    const usedNames = new Set((result.variables ?? []).map((v) => v.name));
    let finalName = name;
    let n = 2;
    while (usedNames.has(finalName)) finalName = `${name}_${n++}`;

    const variable = {
      name: finalName,
      label: String(region.variableLabel || finalName),
      locked: false,
      binding: "user_input",
      richText: true,
      aiConfig: {
        enabled: true,
        promptHint: "Draft this section's content as HTML. Include any rubric/assessment tables as <table> elements aligned with the course's assessment tasks and grading system.",
      },
      source: {
        blockId: region.anchorBlockId,
        endBlockId: paragraphIds.at(-1) ?? region.anchorBlockId,
        regionTables: tableIds,
        replacedParagraphs: paragraphIds.filter((id) => id !== region.anchorBlockId),
        sectionTitle: "Assessment & Rubrics",
      },
    };
    (result.variables = result.variables ?? []).push(variable);
  }
  result._llmRegionsApplied = true;
}

/**
 * Heuristic fallback used only when the LLM produced no replaceableRegions:
 * detects a "Course Assessment Measures"-style heading via text patterns.
 */
function classifyAssessmentRubricRegion(result, semanticStructure) {
  if (result._llmRegionsApplied) return;
  const sections = semanticStructure?.sections ?? [];
  let startIdx = -1;
  let endIdx = sections.length;
  for (let i = 0; i < sections.length; i += 1) {
    const s = sections[i];
    if (s?.type !== "paragraph") continue;
    const text = String(s.fullText ?? s.text ?? "");
    if (startIdx < 0) {
      if (/assessment\s+measures/i.test(text)) startIdx = i;
      continue;
    }
    if (/continuous\s+quality\s+improvement/i.test(text)) {
      endIdx = i;
      break;
    }
  }
  if (startIdx < 0) return;

  const regionSections = sections.slice(startIdx + 1, endIdx);
  const regionTables = regionSections.filter((s) => s.type === "table");
  const regionParas = regionSections.filter((s) => s.type === "paragraph");
  if (regionTables.length === 0 && regionParas.length === 0) return;

  // Course-specific rubric tables are removed from generated documents
  result.removeBlocks = result.removeBlocks || [];
  for (const t of regionTables) {
    if (!result.removeBlocks.includes(t.blockId)) result.removeBlocks.push(t.blockId);
  }

  // Paragraphs already claimed by other variables/loops stay untouched
  const usedBlockIds = new Set();
  for (const v of result.variables ?? []) {
    if (v.source?.blockId) usedBlockIds.add(v.source.blockId);
    if (v.source?.endBlockId) usedBlockIds.add(v.source.endBlockId);
  }
  const replacedParagraphs = regionParas
    .filter((p) => !usedBlockIds.has(p.blockId))
    .map((p) => p.blockId);

  // Anchor = the heading paragraph itself; builder inserts content after it
  const variable = {
    name: "course_assessment_measures",
    label: "Course Assessment Measures",
    locked: false,
    binding: "user_input",
    richText: true,
    aiConfig: {
      enabled: true,
      promptHint: "Draft this section's content as HTML. Include any rubric/assessment tables as <table> elements aligned with the course's assessment tasks and grading system.",
    },
    source: {
      blockId: sections[startIdx].blockId,
      endBlockId: regionParas.at(-1)?.blockId ?? sections[startIdx].blockId,
      regionTables: regionTables.map((t) => t.blockId),
      replacedParagraphs,
      sectionTitle: "Assessment & Rubrics",
    },
  };
  const existingIdx = (result.variables ?? []).findIndex(
    (v) => v.name === variable.name,
  );
  if (existingIdx >= 0) result.variables[existingIdx] = variable;
  else (result.variables = result.variables ?? []).push(variable);
}

/**
 * LLM field cellIndexes occasionally exceed the table's real column count
 * (e.g. percentage@2 on a 2-col table) — those writes silently no-op. Clamp
 * each field to the table's last data column.
 */
function validateLoopFieldCells(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  for (const loop of result.loops ?? []) {
    const table = sections.find((s) => s.blockId === loop.source?.tableBlockId);
    if (!table || !Number.isInteger(table.cols) || table.cols <= 0) continue;
    for (const f of loop.fields ?? []) {
      if (Number.isInteger(f.cellIndex) && f.cellIndex > table.cols - 1) {
        f.cellIndex = table.cols - 1;
      }
    }
  }
}

/**
 * LLM runs can emit duplicate/overlapping loops for the same table (e.g. the
 * CAM split emitted twice, or both a split half and a full-table loop). Keep
 * the first loop for any overlapping [start, start+rowSpan) range on a table;
 * rowSpan-less loops are treated as spanning the whole table.
 */
function dedupeOverlappingLoops(result) {
  const loops = result.loops ?? [];
  const kept = [];
  let dropped = 0;
  for (const loop of loops) {
    const tid = loop.source?.tableBlockId;
    if (!tid) { dropped += 1; continue; }
    const start = Number.isInteger(loop.source?.templateRowIndex) ? loop.source.templateRowIndex : 0;
    const rawSpan = Number(loop.source?.rowSpan);
    const end = Number.isFinite(rawSpan) && rawSpan > 0 ? start + rawSpan : Number.MAX_SAFE_INTEGER;
    const overlaps = kept.some((k) => {
      if (k.source?.tableBlockId !== tid) return false;
      const ks = Number.isInteger(k.source?.templateRowIndex) ? k.source.templateRowIndex : 0;
      const kraw = Number(k.source?.rowSpan);
      const ke = Number.isFinite(kraw) && kraw > 0 ? ks + kraw : Number.MAX_SAFE_INTEGER;
      return start < ke && ks < end;
    });
    if (overlaps) { dropped += 1; continue; }
    kept.push(loop);
  }
  if (dropped > 0) result.loops = kept;
}

/**
 * A 4-col outcome matrix usually holds TWO semantic halves: Program
 * Outcomes/Indicators (rows above) and Course Outcomes/Indicators (rows below a
 * "Course Outcomes"/"Course Indicators" label). One generic loop cannot expose
 * the Course half as its own fields in the UI, so split it into two loops —
 * program half keeps `outcome`/`indicator` fields, course half gets
 * `course_outcome`/`course_indicator` with its own row span.
 */
function splitOutcomeMatrixHalves(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const loops = result.loops ?? [];
  // LLM-split loops carry source.rowSpan — just normalize missing structural bits
  for (const loop of loops) {
    if (!loop.source?.rowSpan) continue;
    if (Array.isArray(loop.protectedColIndices) && loop.protectedColIndices.length > 0) continue;
    const table = sections.find((s) => s.blockId === loop.source?.tableBlockId);
    if (table && table.cols === 4) loop.protectedColIndices = [0, 2];
  }
  for (let li = loops.length - 1; li >= 0; li -= 1) {
    const loop = loops[li];
    const protectedCols = loop.protectedColIndices;
    const isMatrixSig =
      Array.isArray(protectedCols) &&
      protectedCols.length === 2 &&
      protectedCols.includes(0) &&
      protectedCols.includes(2) &&
      (loop.fields ?? []).length === 2;
    if (!isMatrixSig) continue;
    if (loop.source?.rowSpan) continue; // already split

    const table = sections.find((s) => s.blockId === loop.source?.tableBlockId);
    if (!table || !Array.isArray(table.fullRows)) continue;

    let coStart = -1;
    for (let r = 1; r < table.fullRows.length; r += 1) {
      const c0 = String(table.fullRows[r]?.[0] ?? "");
      const c2 = String(table.fullRows[r]?.[2] ?? "");
      if (/course\s+outcome/i.test(c0) || /course\s+indicator/i.test(c2)) {
        coStart = r;
        break;
      }
    }
    if (coStart <= 0) continue;

    const totalRows = table.fullRows.length;
    loop.source.rowSpan = coStart;
    loop.source.outcomePrefix = "PO";
    loop.source.indicatorPrefix = "PI";
    loop.label = "Program Outcomes & Indicators (PO/PI)";
    loop.fields = (loop.fields ?? []).map((f, i) => ({
      ...f,
      label: i === 0 ? "Program Outcome (PO)" : "Program Indicator (PI)",
    }));

    loops.splice(li + 1, 0, {
      name: "course_alignment_matrix",
      label: "Course Outcomes & Indicators (CO/CI)",
      binding: "user_input",
      source: {
        tableBlockId: loop.source.tableBlockId,
        templateRowIndex: coStart,
        rowSpan: totalRows - coStart,
        outcomePrefix: "CO",
        indicatorPrefix: "CI",
      },
      rendering: { ...(loop.rendering ?? {}), rowMode: "repeat" },
      protectedColIndices: [...protectedCols],
      fields: [
        { name: "course_outcome", label: "Course Outcome (CO)", cellIndex: 1, locked: false },
        { name: "course_indicator", label: "Course Indicator (CI)", cellIndex: 3, locked: false },
      ],
    });
  }
}


/**
 * Variables extracted from the SAME block (e.g. cells of one table) belong to
 * the same document section. Propagate the first non-null sectionTitle to
 * siblings — LLM output is inconsistent per-variable.
 */
function propagateSectionTitlesWithinBlocks(result) {
  const byBlock = new Map();
  for (const v of result.variables ?? []) {
    const bid = v.source?.blockId;
    if (!bid) continue;
    if (!byBlock.has(bid)) byBlock.set(bid, []);
    byBlock.get(bid).push(v);
  }
  for (const group of byBlock.values()) {
    const titled = group.find((v) => v.source?.sectionTitle);
    if (!titled) continue;
    for (const v of group) {
      if (!v.source?.sectionTitle) v.source = { ...(v.source ?? {}), sectionTitle: titled.source.sectionTitle };
    }
  }
}

/**
 * Multiple replaceable regions sharing one anchor heading are ONE instructor-
 * editable field (they can author multiple tables inside it). Merge them into
 * the first variable; label generically from the anchor heading text so
 * course-specific names (e.g. "Pre-Oral Defense Rubric") never leak into
 * shared templates.
 */
function mergeRegionVariablesByAnchor(result, semanticStructure) {
  const vars = result.variables ?? [];
  const byAnchor = new Map();
  vars.forEach((v, i) => {
    if (Array.isArray(v.source?.regionTables) && v.source.regionTables.length > 0) {
      const anchor = v.source.blockId;
      if (!byAnchor.has(anchor)) byAnchor.set(anchor, []);
      byAnchor.get(anchor).push(i);
    }
  });
  const drop = new Set();
  for (const idxs of byAnchor.values()) {
    if (idxs.length <= 1) continue;
    idxs.sort((a, b) => a - b);
    const keep = vars[idxs[0]];
    for (let k = 1; k < idxs.length; k += 1) {
      const other = vars[idxs[k]];
      keep.source.regionTables = [...new Set([...(keep.source.regionTables ?? []), ...(other.source?.regionTables ?? [])])];
      keep.source.replacedParagraphs = [...new Set([...(keep.source.replacedParagraphs ?? []), ...(other.source?.replacedParagraphs ?? [])])];
      drop.add(idxs[k]);
    }
    const heading = (semanticStructure?.sections ?? []).find((s) => s.blockId === keep.source.blockId);
    const headingText = String(heading?.fullText ?? heading?.text ?? "").trim();
    if (headingText) {
      keep.label = headingText;
      keep.source.sectionTitle = headingText;
      const slug = headingText.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      const taken = new Set((result.variables ?? []).filter((v) => !drop.has(result.variables.indexOf(v))).map((v) => v.name));
      if (!taken.has(slug)) keep.name = slug;
    }
  }
  if (drop.size > 0) result.variables = vars.filter((_, i) => !drop.has(i));
}

function pruneOverlappingVariables(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const blockIndex = new Map(sections.map((s, i) => [s.blockId, i]));
  const vars = result.variables ?? [];
  const dominated = new Set();
  for (let i = 0; i < vars.length; i++) {
    for (let j = 0; j < vars.length; j++) {
      if (i === j) continue;
      const a = vars[i], b = vars[j];
      const aStart = blockIndex.get(a.source?.blockId);
      const aEnd = a.source?.endBlockId ? blockIndex.get(a.source.endBlockId) : aStart;
      const bStart = blockIndex.get(b.source?.blockId);
      const bEnd = b.source?.endBlockId ? blockIndex.get(b.source.endBlockId) : bStart;
      if (aStart == null || aEnd == null || bStart == null || bEnd == null) continue;
      // Identical ranges: keep the first, drop later duplicates (LLM variance
      // can emit the same section twice under slightly different names).
      if (aStart === bStart && aEnd === bEnd && j > i) {
        dominated.add(j);
        continue;
      }
      // If b's range is strictly inside a's range and a is longer, mark b as dominated
      if (bStart >= aStart && bEnd <= aEnd && (aEnd - aStart) > (bEnd - bStart)) {
        dominated.add(j);
      }
    }
  }
  result.variables = vars.filter((_, idx) => !dominated.has(idx));
}


function addSignatureVariables(result, semanticStructure) {
  if (!semanticStructure || !Array.isArray(semanticStructure.sections)) return;
  const existingNames = new Set((result.variables ?? []).map(v => v.name));
  const existingKeys = new Set((result.variables ?? []).map(v => `${v.source?.blockId}:${v.source?.rowIndex}:${v.source?.cellIndex}`));
  const hasSignatureVar = (result.variables ?? []).some(v => /^(prepared_by|reviewed_by|approved_by|signature_\d+)$/i.test(v.name) || /prepared|reviewed|approved/i.test(v.label || ""));
  if (hasSignatureVar) return;

  const tableSections = semanticStructure.sections.filter(s => s.type === 'table');
  if (tableSections.length === 0) return;

  // Find candidate signature table: prefer last table with 2-4 cols and 1-3 rows at document end
  let sigTable = null;
  // Check from last to first for signature-like text or position near end
  for (let i = tableSections.length - 1; i >= 0; i--) {
    const t = tableSections[i];
    const flat = ((t.fullRows || t.rows || []).flat().join(' ') + ' ' + (t.headerTexts || []).join(' ')).toLowerCase();
    if (/prepared|reviewed|approved|signature|chair|dean|program/.test(flat)) {
      sigTable = t;
      break;
    }
    // Fallback: last table with 1 row 3 cols or 2 rows 3 cols near end is likely signatures
    if (i === tableSections.length - 1 && t.cols >= 2 && t.cols <= 4 && (t.rows === 1 || t.rows === 2 || t.rows === 3)) {
      // Heuristic: if last table and not already a loop, treat as signature
      const isLoop = (result.loops ?? []).some(l => l.source?.tableBlockId === t.blockId);
      if (!isLoop) sigTable = t;
    }
  }
  if (!sigTable) {
    // As final fallback, use last table if it has 1 row 3 cols and is at end (blockId highest)
    const last = tableSections[tableSections.length - 1];
    if (last.cols >= 3 && last.rows <= 2) sigTable = last;
  }
  if (!sigTable) return;

  const rows = sigTable.fullRows || sigTable.rows || [];
  if (!rows.length) return;
  // Determine which row holds signature data: if 1 row, use 0; if 2 rows, use 1 (second row often has names, first row has titles or vice versa)
  // Check if first row looks like titles (Prepared, Reviewed, Approved)
  let targetRowIndex = rows.length - 1;
  if (rows.length === 2) {
    const firstRowText = rows[0].join(' ').toLowerCase();
    if (/prepared|reviewed|approved/.test(firstRowText)) {
      targetRowIndex = 1;
    } else {
      // If second row looks like titles, use first row
      const secondRowText = rows[1].join(' ').toLowerCase();
      if (/prepared|reviewed|approved|instructor|chair|dean/.test(secondRowText)) {
        targetRowIndex = 0;
      } else {
        targetRowIndex = 0; // default to first row for 2-row tables where first row has names
      }
    }
  } else if (rows.length === 1) {
    targetRowIndex = 0;
  } else if (rows.length === 3) {
    // Often 3 rows: names, titles, signature line? Use first row for names
    targetRowIndex = 0;
  }

  const targetRow = rows[targetRowIndex];
  if (!targetRow || targetRow.length < 2) return;
  const colCount = targetRow.length;
  const sigNames = ['prepared_by', 'reviewed_by', 'approved_by', 'noted_by', 'checked_by'];
  const sigLabels = ['Prepared By', 'Reviewed By', 'Approved By', 'Noted By', 'Checked By'];
  for (let c = 0; c < colCount; c++) {
    const varName = sigNames[c] || `signature_${c + 1}`;
    const key = `${sigTable.blockId}:${targetRowIndex}:${c}`;
    if (existingKeys.has(key)) continue;
    // Claim pre-existing signature variables (LLM or earlier runs may have
    // created them without a section) so they group under Signatures.
    if (existingNames.has(varName)) {
      const existing = result.variables.find((v) => v.name === varName);
      if (existing) existing.source = { ...(existing.source ?? {}), sectionTitle: "Signatures" };
      existingNames.add(varName);
      continue;
    }
    const cellText = String(targetRow[c] ?? '').trim();
    // Skip if cell already covered by another variable with same block/row/col?
    result.variables.push({
      name: varName,
      label: sigLabels[c] || `Signature ${c + 1}`,
      type: 'text',
      required: false,
      defaultValue: cellText || sigLabels[c] || `Signature ${c + 1}`,
      source: { blockId: sigTable.blockId, rowIndex: targetRowIndex, cellIndex: c, sectionTitle: "Signatures" },
      reason: `Signature block detected at ${sigTable.blockId} row ${targetRowIndex}`,
    });
    existingNames.add(varName);
    existingKeys.add(key);
  }

  // Also handle paragraph-based signatures after last table (e.g., "Prepared by:" paragraphs)
  const sections = semanticStructure.sections;
  const sigTableIdx = sections.findIndex(s => s.blockId === sigTable.blockId);
  if (sigTableIdx !== -1) {
    for (let i = sigTableIdx + 1; i < Math.min(sigTableIdx + 6, sections.length); i++) {
      const s = sections[i];
      if (s.type === 'paragraph' && s.fullText) {
        const txt = String(s.fullText).trim();
        const lower = txt.toLowerCase();
        let varName = null;
        let varLabel = null;
        if (/^prepared\s*by/i.test(txt) || /^prepared\s*:/i.test(txt)) { varName = 'prepared_by'; varLabel = 'Prepared By'; }
        else if (/^reviewed\s*by/i.test(txt) || /^reviewed\s*:/i.test(txt)) { varName = 'reviewed_by'; varLabel = 'Reviewed By'; }
        else if (/^approved\s*by/i.test(txt) || /^approved\s*:/i.test(txt)) { varName = 'approved_by'; varLabel = 'Approved By'; }
        if (varName) {
          // Check if already a variable for this block
          const existsForBlock = (result.variables ?? []).some(v => v.source?.blockId === s.blockId);
          if (existsForBlock) {
            existingNames.add(varName);
          } else if (!existingNames.has(varName)) {
            result.variables.push({
              name: varName,
              label: varLabel,
              type: 'text',
              required: false,
              defaultValue: txt,
              source: { blockId: s.blockId, sectionTitle: "Signatures" },
              reason: `Signature paragraph detected at ${s.blockId}`,
            });
            existingNames.add(varName);
          } else {
            // Claim pre-existing signature variable under the Signatures section
            const existing = result.variables.find(v => v.name === varName);
            if (existing) existing.source = { ...(existing.source ?? {}), sectionTitle: "Signatures" };
          }
        }
      }
    }
  }
}

function hydrateLoopDefaults(result, semanticStructure) {
  const lockedByName = new Map(
    (result.lockedFields ?? []).map((f) => [f.name, f]),
  );

  for (const loop of result.loops ?? []) {
    const table = (semanticStructure.sections ?? []).find(
      (s) => s.blockId === loop.source?.tableBlockId,
    );
    if (!Array.isArray(table?.fullRows)) continue;

    const startIndex = Number.isInteger(loop.source.templateRowIndex)
      ? loop.source.templateRowIndex
      : 0;

    const span =
      Number.isInteger(loop.source.rowSpan) && loop.source.rowSpan > 0
        ? Math.min(loop.source.rowSpan, table.fullRows.length - startIndex)
        : table.fullRows.length - startIndex;

    const rows = table.fullRows.slice(startIndex, startIndex + span).map((row) => {
      const item = {};
      for (const field of loop.fields ?? []) {
        if (field?.name && Number.isInteger(field.cellIndex)) {
          const val = cleanupLockedText(row[field.cellIndex]);
          if (val) item[field.name] = val;
        }
      }
      return item;
    }).filter((row) => Object.keys(row).length > 0);

    if (rows.length > 0) {
      lockedByName.set(loop.name, { name: loop.name, value: rows });
    }
  }

  result.lockedFields = Array.from(lockedByName.values());
}

module.exports = {
  addSignatureVariables,
  enrichClassification,
  normalizeName,
  uniqueFieldName,
  cleanupLockedText,
};
