"use strict";

const { toTitleCaseLabel } = require("./normalize");
const { isTableLikeBlockId, isSyntheticTableBlockId } = require("../../docx/tabular");

// Structure-reshape phases of classification enrichment: prune and
// deduplicate variables/loops, configure matrix tables, validate cells, and
// apply replaceable regions. Called in order by the enrich orchestrator.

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
    if (!isTableLikeBlockId(v.source?.blockId) || !Number.isInteger(v.source.rowIndex)) {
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

    if (table.synthetic) {
      // A tab-built grid has no cell borders to relocate a pointer into, and its
      // label/value separator is glued into the value text, so the colon heurics
      // below would move fields onto their own label. Take the classifier's
      // column, and keep a blank pointer rather than dropping the field.
      if (!String(row[cellIdx] ?? "").trim()) {
        const filled = row.findIndex((c, i) => i > cellIdx && String(c ?? "").trim() !== "");
        if (filled !== -1) cellIdx = filled;
      }
      v.source.cellIndex = cellIdx;
      v.source.bodyIndex = table.sourceChildBodyIndices?.[v.source.rowIndex];
      // The row's wrapped-off overflow belongs to this cell, so the variable
      // that owns the cell owns those paragraphs too and the fill can remove
      // them instead of leaving the author's text under the new value.
      const continuations = (table.sourceChildContinuations?.[v.source.rowIndex] ?? [])
        .filter((c) => c.cellIndex === cellIdx)
        .map((c) => c.bodyIndex);
      if (continuations.length) v.source.continuationBodyIndices = continuations;
      validVars.push(v);
      continue;
    }

    const cellText = String(row[cellIdx] ?? "").trim();
    const hasColonInRow = row.some((c, i) => i >= cellIdx && String(c ?? "").trim() === ":");
    const isLabel =
      cellText.endsWith(":") ||
      /^[A-Z0-9IVXLCDM]+[.)]\s+[A-Za-z]/i.test(cellText) ||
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
      .filter((v) => isTableLikeBlockId(v.source?.blockId) && Number.isInteger(v.source?.rowIndex))
      .map((v) => v.source.blockId)
  );

  for (let i = 0; i < vars.length; i++) {
    const v = vars[i];
    if (isTableLikeBlockId(v.source?.blockId) && !Number.isInteger(v.source?.rowIndex) && tablesWithCellVars.has(v.source.blockId)) {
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
    // A tab-built grid repeats nothing: its rows are distinct fields, so a loop
    // over it would clone one row's paragraphs across the document.
    if (!tid || isSyntheticTableBlockId(tid)) { dropped += 1; continue; }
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
module.exports = {
  pruneDuplicateLoops,
  pruneDuplicateLoopVariables,
  sanitizeTableVariables,
  pruneOverlappingVariables,
  resolveDuplicateVariableNames,
  detectAndConfigureMatrixTables,
  correctTemplateRowIndices,
  dedupeOverlappingLoops,
  validateLoopFieldCells,
  splitOutcomeMatrixHalves,
  applyReplaceableRegions,
};
