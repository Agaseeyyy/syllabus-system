const { hydrateLoopDefaults } = require("./loop-defaults");
const { addSignatureVariables } = require("./signature-detector");
const { normalizeName, uniqueFieldName } = require("./naming");
const { isTrueColumnHeaderRow } = require("../structure/field-helpers");

/**
 * Enriches and normalizes the AI-generated template classification.
 * Associates form table coordinates (Course Information cells), signature blocks,
 * table header indices, and eliminates duplicates.
 */
function enrichClassification(result, semanticStructure) {
  if (!result || typeof result !== "object") return result;

  pruneDuplicateLoops(result);
  pruneDuplicateLoopVariables(result);
  pruneDuplicateVariables(result);
  resolveDuplicateVariableNames(result, semanticStructure);
  addSignatureVariables(result, semanticStructure);
  correctTemplateRowIndices(result, semanticStructure);
  addMissedTableVariables(result, semanticStructure);
  hydrateLoopDefaults(result, semanticStructure);
  hydrateLoopLabels(result);

  return result;
}

function hydrateLoopLabels(result) {
  for (const loop of result.loops ?? []) {
    if (!loop.label || loop.label === "undefined") {
      loop.label = loop.name
        .replace(/^ix_/, "")
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }
}

function pruneDuplicateLoops(result) {
  const seen = new Set();
  result.loops = (result.loops ?? []).filter((loop) => {
    if (!loop?.name) return false;
    if (seen.has(loop.name)) return false;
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

function resolveDuplicateVariableNames(result, semanticStructure) {
  const seen = {};
  const resolved = [];

  for (const variable of result.variables ?? []) {
    if (!seen[variable.name]) {
      seen[variable.name] = 1;
      resolved.push({ ...variable });
    } else {
      seen[variable.name] += 1;
      const uniqueName = `${variable.name}_${seen[variable.name]}`;
      resolved.push({
        ...variable,
        name: uniqueName,
      });
    }
  }

  result.variables = resolved;
}

/**
 * Discovers form-table cells (e.g. Course Information table) and attaches exact
 * coordinates { blockId, rowIndex, cellIndex } so DocumentBuilder can target them directly.
 */
function addMissedTableVariables(result, semanticStructure) {
  const loopTables = new Set(
    (result.loops ?? [])
      .map((loop) => loop.source?.tableBlockId)
      .filter(Boolean),
  );
  const sections = semanticStructure?.sections ?? [];
  const existingSources = new Set(
    (result.variables ?? [])
      .map((variable) => variable.source)
      .filter(Boolean)
      .map(
        (source) => `${source.blockId}:${source.rowIndex}:${source.cellIndex}`,
      ),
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
      const label = labelCell.text.replace(/:+$/, "").trim();
      if (!label || label.length > 60) continue;

      const valueCells = nonEmpty
        .slice(colonIndex + 1)
        .filter((cell) => cell.text !== ":");

      if (valueCells.length > 0) {
        addVariable(
          label,
          section.blockId,
          rowIndex,
          valueCells[0].index,
          valueCells[valueCells.length - 1].index,
        );
        continue;
      }

      // Handle label with value in subsequent row (e.g. Course Description block)
      const nextRow = rows[rowIndex + 1];
      if (!Array.isArray(nextRow)) continue;
      const nextNonEmpty = nextRow
        .map((cell, index) => ({ text: String(cell ?? "").trim(), index }))
        .filter((cell) => cell.text.length > 0);
      if (nextNonEmpty.length === 0 || nextNonEmpty.length > 2) continue;
      const contentCell = nextNonEmpty[0];
      if (contentCell.text.length < 30) continue;
      addVariable(label, section.blockId, rowIndex + 1, contentCell.index, undefined);
    }
  }

  if (additions.length > 0) {
    result.variables = [...(result.variables ?? []), ...additions];
  }
}

/**
 * Calibrates table loop templateRowIndex so that table headers are safely preserved.
 */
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

module.exports = {
  enrichClassification,
};
