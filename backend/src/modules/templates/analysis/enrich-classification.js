"use strict";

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
  dedupeOverlappingLoops(result);
  validateLoopFieldCells(result, semanticStructure);
  splitOutcomeMatrixHalves(result, semanticStructure);
  applyReplaceableRegions(result, semanticStructure);
  attachCanonicalSectionTitles(result, semanticStructure);
  hydrateLoopDefaults(result, semanticStructure);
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

    // Check if table has vertical label column geometry in Col 0 (empty cells after row 0 indicate vertical merge)
    const isMergedMatrix = (loop.protectedColIndices && loop.protectedColIndices.includes(0)) ||
      table.fullRows.slice(1, Math.min(5, table.fullRows.length)).some((r) => !String(r[0] || "").trim());

    if (isMergedMatrix) {
      loop.protectedColIndices = [0, 2];
      if (!Number.isInteger(loop.source.templateRowIndex)) {
        loop.source.templateRowIndex = 0;
      }
      if (!loop.fields || loop.fields.length === 0) {
        loop.fields = [
          { name: "outcome", label: "Outcome", cellIndex: 1, locked: false },
          { name: "indicator", label: "Indicator", cellIndex: 3, locked: false },
        ];
      }
    }
  }
}

function correctTemplateRowIndices(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];

  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId || !Number.isInteger(loop.source?.templateRowIndex)) continue;

    // Matrix tables with protected label columns (e.g. CAM with vertical Col 0 & Col 2)
    // have data starting at Row 0 (or their split row start); do not force +1 header offset.
    if (Array.isArray(loop.protectedColIndices) && loop.protectedColIndices.length > 0) {
      continue;
    }

    const table = sections.find((s) => s.blockId === tableBlockId);
    if (!table) continue;

    const rows = table.fullRows ?? table.cellPreview ?? [];
    if (rows.length === 0) continue;

    // Clamp templateRowIndex to valid table row bounds
    loop.source.templateRowIndex = Math.max(0, Math.min(loop.source.templateRowIndex, rows.length - 1));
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
    let coStart = -1;
    for (let r = 1; r < table.fullRows.length; r += 1) {
      const c0 = String(table.fullRows[r]?.[0] ?? "").trim();
      const c2 = String(table.fullRows[r]?.[2] ?? "").trim();
      if (c0.length > 0 || c2.length > 0) {
        coStart = r;
        break;
      }
    }
    if (coStart <= 0) continue;

    const totalRows = table.fullRows.length;
    loop.source.rowSpan = coStart;
    loop.source.outcomePrefix = "PO";
    loop.source.indicatorPrefix = "PI";
    loop.label = loop.label || "Program Outcomes & Indicators (PO/PI)";
    loop.fields = (loop.fields ?? []).map((f, i) => ({
      ...f,
      label: f.label || (i === 0 ? "Program Outcome (PO)" : "Program Indicator (PI)"),
    }));

    const nextC0 = String(table.fullRows[coStart]?.[0] ?? "").trim();
    const nextC2 = String(table.fullRows[coStart]?.[2] ?? "").trim();
    const nextLabel = nextC0 || nextC2 || "Course Outcomes & Indicators (CO/CI)";

    loops.splice(li + 1, 0, {
      name: "course_alignment_matrix",
      label: nextLabel.length > 40 ? "Course Outcomes & Indicators (CO/CI)" : toTitleCaseLabel(nextLabel),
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

  // Find tables that have fine-grained cell variables
  const tablesWithCellVars = new Set(
    vars
      .filter((v) => v.source?.blockId?.startsWith("tbl_") && Number.isInteger(v.source?.rowIndex))
      .map((v) => v.source.blockId)
  );

  for (let i = 0; i < vars.length; i++) {
    const v = vars[i];
    // Drop coarse whole-table variables if fine-grained cell variables exist for that table
    if (v.source?.blockId?.startsWith("tbl_") && !Number.isInteger(v.source?.rowIndex) && tablesWithCellVars.has(v.source.blockId)) {
      dominated.add(i);
      continue;
    }

    for (let j = 0; j < vars.length; j++) {
      if (i === j || dominated.has(j)) continue;
      const a = vars[i], b = vars[j];
      const aStart = blockIndex.get(a.source?.blockId);
      const aEnd = a.source?.endBlockId ? blockIndex.get(a.source.endBlockId) : aStart;
      const bStart = blockIndex.get(b.source?.blockId);
      const bEnd = b.source?.endBlockId ? blockIndex.get(b.source.endBlockId) : bStart;
      if (aStart == null || aEnd == null || bStart == null || bEnd == null) continue;

      // For table cells with different rowIndex/cellIndex, never mark as duplicate/dominated
      const aIsCell = Number.isInteger(a.source?.rowIndex);
      const bIsCell = Number.isInteger(b.source?.rowIndex);
      if (aIsCell || bIsCell) {
        if (aIsCell && bIsCell) {
          if (a.source.blockId === b.source.blockId && a.source.rowIndex === b.source.rowIndex && a.source.cellIndex === b.source.cellIndex && j > i) {
            dominated.add(j);
          }
        }
        continue;
      }

      // Identical paragraph ranges: keep first, drop later duplicate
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
  enrichClassification,
  normalizeName,
  uniqueFieldName,
  cleanupLockedText,
};
