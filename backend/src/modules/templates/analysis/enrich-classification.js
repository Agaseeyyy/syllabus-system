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
function enrichClassification(result, semanticStructure) {
  if (!result || typeof result !== "object") return result;

  // 1. Normalize variable and loop names
  result.variables = (result.variables ?? []).map((v) => ({
    ...v,
    name: normalizeName(v.name),
    label: v.label || v.name,
    locked: Boolean(v.locked),
  }));

  result.loops = (result.loops ?? []).map((loop) => ({
    ...loop,
    name: normalizeName(loop.name),
    label: loop.label || loop.name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    fields: (loop.fields ?? []).map((f) => ({
      ...f,
      name: normalizeName(f.name),
      locked: Boolean(f.locked),
    })),
  }));

  // 2. Prune duplicates
  pruneDuplicateLoops(result);
  pruneDuplicateLoopVariables(result);
  pruneDuplicateVariables(result);
  resolveDuplicateVariableNames(result);

  // 3. Attach coordinates and defaults
  correctTemplateRowIndices(result, semanticStructure);
  addMissedTableVariables(result, semanticStructure);
  addMissedParagraphVariables(result, semanticStructure);
  resolveParagraphVariableSpans(result, semanticStructure);
  discoverUnclassifiedSections(result, semanticStructure);
  hydrateLoopDefaults(result, semanticStructure);

  return result;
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

function correctTemplateRowIndices(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];

  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId || !Number.isInteger(loop.source?.templateRowIndex)) continue;

    const table = sections.find((s) => s.blockId === tableBlockId);
    if (!table) continue;

    const rows = table.fullRows ?? table.cellPreview ?? [];
    let idx = loop.source.templateRowIndex;

    const isHeader0 = isTrueColumnHeaderRow(rows[0]);
    if (!isHeader0 && idx > 0) {
      while (idx > 0) {
        const prevRow = rows[idx - 1];
        if (!Array.isArray(prevRow)) break;
        const nonLabelFields = (loop.fields ?? []).filter((f) => Number.isInteger(f.cellIndex));
        const hasFieldData = nonLabelFields.some((f) => {
          const text = String(prevRow[f.cellIndex] ?? "").trim();
          return text.length > 0;
        });
        if (hasFieldData) idx--;
        else break;
      }
    } else {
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
    if (v.source?.blockId) coveredBlocks.add(v.source.blockId);
    if (v.source?.endBlockId) coveredBlocks.add(v.source.endBlockId);
  });
  (result.loops ?? []).forEach((l) => {
    if (l.source?.tableBlockId) coveredBlocks.add(l.source.tableBlockId);
  });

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

    const rows = table.fullRows.slice(startIndex, startIndex + 3).map((row) => {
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
