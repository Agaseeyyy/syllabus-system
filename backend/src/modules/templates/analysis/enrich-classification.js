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

const TITLE_CASE_CONNECTORS = new Set([
  "a", "an", "and", "as", "at", "but", "by", "for", "in", "nor", "of",
  "on", "or", "so", "the", "to", "up", "yet",
]);

const TITLE_CASE_ACRONYMS = new Set(["sdg", "tla", "po", "co", "pi", "ci", "it", "cs", "ai"]);
const ROMAN_TOKEN = /^(M{0,4}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3}))$/i;

/**
 * Deterministic Title Case for field labels.
 */
function toTitleCaseLabel(value) {
  if (value == null) return value;
  const s = String(value).trim();
  if (!s) return s;
  const labelIsAllCaps = s === s.toUpperCase();
  const withoutPossessive = s.replace(/([A-Za-z]+)(['’])/g, (m, w, ap) => `${w.toLowerCase()}${ap}`);
  return withoutPossessive
    .replace(/[A-Za-z]+/g, (word, offset, whole) => {
      const lower = word.toLowerCase();
      const prev = whole[offset - 1] || "";
      const next = whole[offset + word.length] || "";
      const isLastWord = /^\s*$/.test(whole.slice(offset + word.length));
      const isPossessiveS = prev === "'" || prev === "’";
      const isPluralMarker = prev === "(" || prev === "/";
      if (isPossessiveS && lower === "s") return "s";
      if (isPluralMarker && lower === "s") return "s";
      if (ROMAN_TOKEN.test(word)) return word.toUpperCase();
      if (isLastWord && TITLE_CASE_CONNECTORS.has(lower)) return word.charAt(0).toUpperCase() + lower.slice(1);
      if (!labelIsAllCaps && /^[A-Z]{2,}$/.test(word)) return word;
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

// Cap on example rows kept per loop. Rubric-style tables can run 60 rows;
// a dozen rows already carries the format, and prompt size stays bounded.
const EXAMPLE_ROWS_MAX = 12;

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
    binding: typeof v.binding === "string" && v.binding.trim() ? v.binding.trim() : undefined,
    locked: Boolean(v.locked),
    aiConfig: normalizeAiConfig(v.aiConfig, Boolean(v.locked), v.name, false),
    source: {
      ...(v.source ?? {}),
      ...(v.sectionTitle ? { sectionTitle: v.sectionTitle } : {}),
    },
  }));

  result.loops = (result.loops ?? []).map((loop) => ({
    ...loop,
    name: normalizeName(loop.name),
    label: toTitleCaseLabel(loop.label || loop.name.replace(/_/g, " ")),
    binding: typeof loop.binding === "string" && loop.binding.trim() ? loop.binding.trim() : undefined,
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

  // 2. Structural normalization & deduplication
  pruneDuplicateLoops(result);
  pruneDuplicateLoopVariables(result);
  sanitizeTableVariables(result, semanticStructure);
  pruneOverlappingVariables(result, semanticStructure);
  resolveDuplicateVariableNames(result);

  // 3. Matrix & region geometry
  detectAndConfigureMatrixTables(result, semanticStructure);
  correctTemplateRowIndices(result, semanticStructure);
  dedupeOverlappingLoops(result);
  validateLoopFieldCells(result, semanticStructure);
  splitOutcomeMatrixHalves(result, semanticStructure);
  applyReplaceableRegions(result, semanticStructure);

  // 4. Section titles & ordering
  attachCanonicalSectionTitles(result, semanticStructure);
  propagateSectionTitlesWithinBlocks(result);
  mergeRegionVariablesByAnchor(result, semanticStructure);
  hydrateLoopDefaults(result, semanticStructure);
  hydrateVariableExampleContent(result, semanticStructure);
  deriveSectionOrderAndSections(result, semanticStructure);

  return result;
}

// Cap on example content kept per variable. Rubric regions can span pages;
// 4000 characters carries the format without bloating prompts.
const VARIABLE_EXAMPLE_MAX_CHARS = 4000;

function serializeTableRowsAsText(table) {
  const lines = [];
  for (const row of table.fullRows ?? []) {
    const cells = row.map((cell) => String(cell ?? "").trim().replace(/\n+/g, " / ")).filter(Boolean);
    if (cells.length > 0) lines.push(cells.join(" | "));
  }
  return lines.join("\n");
}

// TEMPLATE EXAMPLE CONTENT: keep a sample of each variable's original text so
// generation prompts can show the template's own format for rich sections
// (categorized reference lists, rubric regions). Paragraph variables take
// their span text; region variables take their tables serialized. Capped per
// variable to keep prompt size bounded.
function hydrateVariableExampleContent(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const sectionById = new Map(sections.map((s) => [s.blockId, s]));

  for (const variable of result.variables ?? []) {
    if (variable?.locked || variable?.defaultOnly) continue;
    if (variable.exampleContent) continue;
    const source = variable.source ?? {};
    let content = "";

    const regionTables = Array.isArray(source.regionTables) ? source.regionTables : [];
    if (regionTables.length > 0) {
      const parts = [];
      for (const tableId of regionTables) {
        const table = sectionById.get(tableId);
        if (table?.type !== "table") continue;
        const heading = String(sections.find((s) => s.id === (table.fullRows?.[0]?.[0] ?? ""))?.fullText ?? "").trim();
        if (heading) parts.push(heading);
        parts.push(serializeTableRowsAsText(table));
      }
      content = parts.filter(Boolean).join("\n\n");
    } else if (source.blockId?.startsWith("p_")) {
      const startBlock = sectionById.get(source.blockId);
      const endBlock = source.endBlockId ? sectionById.get(source.endBlockId) : startBlock;
      if (startBlock?.type !== "paragraph") continue;
      const startIndex = sections.indexOf(startBlock);
      const endIndex = endBlock ? sections.indexOf(endBlock) : startIndex;
      if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) continue;
      const texts = [];
      for (let i = startIndex; i <= Math.min(endIndex, startIndex + 40); i++) {
        const s = sections[i];
        if (s?.type === "paragraph" && s.fullText?.trim()) texts.push(s.fullText.trim());
        // A nested table inside the span contributes its rows too.
        if (s?.type === "table") texts.push(serializeTableRowsAsText(s));
      }
      content = texts.join("\n");
    }

    content = cleanupLockedText(content);
    if (content.length >= 40) {
      variable.exampleContent = content.length > VARIABLE_EXAMPLE_MAX_CHARS
        ? content.slice(0, VARIABLE_EXAMPLE_MAX_CHARS) + "…(truncated)"
        : content;
    }
  }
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

    let cellIdx = v.source.cellIndex ?? 0;
    cellIdx = Math.max(0, Math.min(cellIdx, row.length - 1));

    const cellText = String(row[cellIdx] ?? "").trim();
    const hasColonInRow = row.some((c, i) => i >= cellIdx && String(c ?? "").trim() === ":");
    const isLabel =
      cellText.endsWith(":") ||
      /^[A-Z0-9IVXLCDM]+[\.\)]\s+[A-Za-z]/i.test(cellText) ||
      (hasColonInRow && cellIdx === 0);

    if (isLabel) {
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

      // Check if subsequent row contains the actual text (e.g. Course Description on next merged row)
      const nextRow = table.fullRows[v.source.rowIndex + 1];
      if (valueIdx === -1 && Array.isArray(nextRow) && nextRow.length === 1 && String(nextRow[0] || "").trim().length > 20) {
        v.source.rowIndex = v.source.rowIndex + 1;
        v.source.cellIndex = 0;
        validVars.push(v);
        continue;
      }

      if (valueIdx !== -1) {
        v.source.cellIndex = valueIdx;
        validVars.push(v);
      }
    } else {
      v.source.cellIndex = cellIdx;
      validVars.push(v);
    }
  }

  result.variables = validVars;
}

function pruneOverlappingVariables(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const blockIndex = new Map(sections.map((s, i) => [s.blockId, i]));
  const vars = result.variables ?? [];
  const dominated = new Set();

  const tablesWithCellVars = new Set(
    vars
      .filter((v) => v.source?.blockId?.startsWith("tbl_") && Number.isInteger(v.source?.rowIndex))
      .map((v) => v.source.blockId)
  );

  for (let i = 0; i < vars.length; i++) {
    const v = vars[i];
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

      if (aStart === bStart && aEnd === bEnd && j > i) {
        dominated.add(j);
        continue;
      }
      if (bStart >= aStart && bEnd <= aEnd && (aEnd - aStart) > (bEnd - bStart)) {
        dominated.add(j);
      }
    }
  }
  result.variables = vars.filter((_, idx) => !dominated.has(idx));
}

function detectAndConfigureMatrixTables(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];

  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) continue;
    const table = sections.find((s) => s.blockId === tableBlockId);
    if (!table || table.cols !== 4 || !Array.isArray(table.fullRows) || table.fullRows.length < 4) continue;

    const isMergedMatrix = (loop.protectedColIndices && loop.protectedColIndices.includes(0)) ||
      table.fullRows.slice(1, Math.min(5, table.fullRows.length)).some((r) => !String(r[0] || "").trim());

    if (isMergedMatrix) {
      loop.protectedColIndices = [0, 2];
      // The first matrix group (e.g. Program Outcomes) ALWAYS starts at row 0 (where PO1 is)
      if (loop.source.templateRowIndex === 1 || !Number.isInteger(loop.source.templateRowIndex)) {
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

    if (Array.isArray(loop.protectedColIndices) && loop.protectedColIndices.length > 0) {
      continue;
    }

    const table = sections.find((s) => s.blockId === tableBlockId);
    if (!table) continue;

    const rows = table.fullRows ?? table.cellPreview ?? [];
    if (rows.length === 0) continue;

    loop.source.templateRowIndex = Math.max(0, Math.min(loop.source.templateRowIndex, rows.length - 1));
  }
}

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

function splitOutcomeMatrixHalves(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const loops = result.loops ?? [];

  const matrixTables = new Map();
  for (const s of sections) {
    if (s.type === "table" && s.cols === 4 && Array.isArray(s.fullRows) && s.fullRows.length >= 4) {
      const isMerged = s.fullRows.slice(1, Math.min(5, s.fullRows.length)).some((r) => !String(r[0] || "").trim());
      if (isMerged) {
        let coStart = -1;
        for (let r = 1; r < s.fullRows.length; r += 1) {
          const c0 = String(s.fullRows[r]?.[0] ?? "").trim();
          const c2 = String(s.fullRows[r]?.[2] ?? "").trim();
          if (c0.length > 0 || c2.length > 0) {
            coStart = r;
            break;
          }
        }
        if (coStart > 0) {
          matrixTables.set(s.blockId, { table: s, coStart, totalRows: s.fullRows.length });
        }
      }
    }
  }

  for (const [tableBlockId, { table, coStart, totalRows }] of matrixTables.entries()) {
    const tableLoops = loops.filter((l) => l.source?.tableBlockId === tableBlockId);
    if (tableLoops.length === 0) continue;

    if (tableLoops.length >= 2) {
      const poLoop = tableLoops[0];
      const coLoop = tableLoops[1];

      poLoop.source.templateRowIndex = 0;
      poLoop.source.rowSpan = coStart;
      poLoop.protectedColIndices = [0, 2];

      coLoop.source.templateRowIndex = coStart;
      coLoop.source.rowSpan = totalRows - coStart;
      coLoop.protectedColIndices = [0, 2];
    } else {
      const poLoop = tableLoops[0];
      poLoop.source.templateRowIndex = 0;
      poLoop.source.rowSpan = coStart;
      poLoop.protectedColIndices = [0, 2];
      poLoop.source.outcomePrefix = "PO";
      poLoop.source.indicatorPrefix = "PI";
      poLoop.label = poLoop.label || "Program Outcomes & Indicators (PO/PI)";
      poLoop.fields = (poLoop.fields ?? []).map((f, i) => ({
        ...f,
        label: f.label || (i === 0 ? "Program Outcome (PO)" : "Program Indicator (PI)"),
      }));

      const nextC0 = String(table.fullRows[coStart]?.[0] ?? "").trim();
      const nextC2 = String(table.fullRows[coStart]?.[2] ?? "").trim();
      const nextLabel = nextC0 || nextC2 || "Course Outcomes & Indicators (CO/CI)";
      const insertIdx = loops.indexOf(poLoop) + 1;

      loops.splice(insertIdx, 0, {
        name: "course_alignment_matrix",
        label: nextLabel.length > 40 ? "Course Outcomes & Indicators (CO/CI)" : toTitleCaseLabel(nextLabel),
        binding: "user_input",
        source: {
          tableBlockId,
          templateRowIndex: coStart,
          rowSpan: totalRows - coStart,
          outcomePrefix: "CO",
          indicatorPrefix: "CI",
          sectionTitle: poLoop.source?.sectionTitle || "II. CONSTRUCTIVE ALIGNMENT MATRIX",
        },
        rendering: { ...(poLoop.rendering ?? {}), rowMode: "repeat" },
        protectedColIndices: [0, 2],
        fields: [
          { name: "course_outcome", label: "Course Outcome (CO)", cellIndex: 1, locked: false },
          { name: "course_indicator", label: "Course Indicator (CI)", cellIndex: 3, locked: false },
        ],
      });
    }
  }
}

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
}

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

    // TEMPLATE EXAMPLE ROWS: keep the template's own rows for every loop, not
    // only locked ones. Generation prompts render these so the model matches
    // the template's per-row format, tone, and level of detail. Locked loops
    // carry their full rows in lockedFields; unlocked loops would otherwise
    // reach the model as bare field names with no format reference.
    loop.exampleRows = rows.slice(0, EXAMPLE_ROWS_MAX);

    if (rows.length > 0) {
      lockedByName.set(loop.name, { name: loop.name, value: rows });
    }
  }

  result.lockedFields = Array.from(lockedByName.values());
}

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

module.exports = {
  enrichClassification,
  normalizeName,
  uniqueFieldName,
  cleanupLockedText,
};
