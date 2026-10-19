"use strict";

const { isTableLikeBlockId, isSyntheticTableBlockId } = require("../../docx/tabular");
const { isStackedOutcomeText } = require("../../utils/parse-program-outcomes");
const { numberedOutlineHeadingBody } = require("./sections");

// Structure-derivation phases: merge duplicates whose pointers are IDENTICAL
// (the validator lets those through on purpose) and attach geometry the
// extraction knows but the classification does not carry. Slots that merely
// looked wrong were re-asked before this layer ever ran — repairing them
// here is how the old enrich layer shipped silent misassignments, so every
// such branch is deleted (see Phase 5). Called in order by the derive
// orchestrator.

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

/**
 * A tab-built synthetic grid stores its per-row body paragraph index and the
 * row's wrapped-off continuation paragraphs outside the grid cells. The
 * variable that owns a cell must own those continuations too, or the fill
 * leaves the author's overflow text under the new value. Pointers themselves
 * are trusted (validated); only this extraction metadata is attached.
 */
function attachSyntheticCellBodyIndices(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  for (const v of result.variables ?? []) {
    if (!isTableLikeBlockId(v.source?.blockId) || !Number.isInteger(v.source.rowIndex)) continue;
    const table = Number.isInteger(v.source.bodyIndex)
      ? sections.find((section) => section.synthetic && section.sourceChildBodyIndices?.includes(v.source.bodyIndex))
      : sections.find((section) => section.blockId === v.source.blockId);
    if (!table?.synthetic) continue;
    if (Number.isInteger(v.source.bodyIndex)) {
      v.source.blockId = table.blockId;
      v.source.rowIndex = table.sourceChildBodyIndices.indexOf(v.source.bodyIndex);
    }
    v.source.bodyIndex = table.sourceChildBodyIndices?.[v.source.rowIndex];
    v.source.tabularNumberingOffset = table.sourceChildNumberingOffsets?.[v.source.rowIndex] ?? 0;
    for (const cleanupSource of v.source.preparedContinuationSources ?? []) {
      if (!isSyntheticTableBlockId(cleanupSource?.blockId) || !Number.isInteger(cleanupSource.rowIndex)) continue;
      const cleanupTable = sections.find((section) => section.synthetic && section.blockId === cleanupSource.blockId);
      if (!cleanupTable) continue;
      cleanupSource.bodyIndex = cleanupTable.sourceChildBodyIndices?.[cleanupSource.rowIndex];
      cleanupSource.tabularNumberingOffset = cleanupTable.sourceChildNumberingOffsets?.[cleanupSource.rowIndex] ?? 0;
    }
    const continuations = (table.sourceChildContinuations?.[v.source.rowIndex] ?? [])
      .filter((c) => c.cellIndex === (v.source.cellIndex ?? 0))
      .map((c) => c.bodyIndex);
    if (continuations.length) v.source.continuationBodyIndices = continuations;
  }
}

/**
 * Drops variables whose pointer is byte-identical to an earlier one (the
 * validator treats an identical pointer with the same name as a duplicate to
 * merge, and only a CONFLICTING pointer is a re-ask issue).
 */
function pruneIdenticalDuplicateVariables(result) {
  const seen = new Set();
  result.variables = (result.variables ?? []).filter((v) => {
    const s = v.source ?? {};
    const key = Number.isInteger(s.rowIndex)
      ? `c|${s.blockId}|${s.rowIndex}|${s.cellIndex ?? 0}|${s.paragraphIndex ?? "all"}`
      : `b|${s.blockId}|${s.endBlockId ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * On a 4-column outcome matrix the label columns (0 and 2) carry text only in
 * each group's FIRST row — below that the cell is a vertical-merge
 * continuation. A loop must never write into those columns; the empty-cell
 * pattern in rows 1-4 is extraction truth, so derive protection from it.
 * (Two-group matrices get [0,2] from splitOutcomeMatrixHalves; this covers
 * single-group matrices the split never fires on.)
 */
function protectMatrixLabelColumns(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  for (const loop of result.loops ?? []) {
    if (Array.isArray(loop.protectedColIndices) && loop.protectedColIndices.length > 0) continue;
    const table = sections.find((s) => s.blockId === loop.source?.tableBlockId);
    if (!table || table.cols !== 4 || !Array.isArray(table.fullRows) || table.fullRows.length < 4) continue;
    const sample = table.fullRows.slice(1, Math.min(5, table.fullRows.length));
    const colMerged = (i) => sample.some((r) => !String(r[i] || "").trim());
    if (colMerged(0) && colMerged(2)) loop.protectedColIndices = [0, 2];
  }
}

// Persist the stacked-cell layout (every PO in one merged cell) so prefill never guesses it.
function deriveOutcomeLayout(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  for (const loop of result.loops ?? []) {
    if (loop.outcomeLayout) continue;
    const bound = (loop.fields ?? []).find((f) => f?.binding === "program_outcomes" ||
      (f?.semanticRole ?? f?.semantic?.role) === "program_outcome");
    if (!bound) continue;
    const table = sections.find((s) => s.blockId === loop.source?.tableBlockId);
    if (!table || !Array.isArray(table.fullRows)) continue;
    const cellIndex = Number.isInteger(bound.cellIndex) ? bound.cellIndex : 0;
    // An aggregate matrix has one physical data row shared with template-owned
    // institutional cells. Its layout does not depend on outcome code spelling.
    const singleMatrixRow = Number.isInteger(loop.source?.templateRowIndex) &&
      table.fullRows.length - loop.source.templateRowIndex === 1 &&
      (loop.fields ?? []).some(field => field.valueSource === "template");
    if (singleMatrixRow || table.fullRows.some((row) => isStackedOutcomeText(row?.[cellIndex]))) {
      loop.outcomeLayout = "stacked_cell";
    }
  }
}

/**
 * Drops loops with a byte-identical (table, start row, span) pointer to an
 * earlier loop. Partially-overlapping spans are NOT dropped here — an overlap
 * the model actually meant must surface as a loud compile conflict, not be
 * silently resolved.
 */
function dedupeIdenticalLoops(result) {
  const seen = new Set();
  const kept = [];
  for (const loop of result.loops ?? []) {
    const tid = loop.source?.tableBlockId;
    // A tab-built grid repeats nothing: its rows are distinct fields, so a loop
    // over it would clone one row's paragraphs across the document.
    if (!tid || isSyntheticTableBlockId(tid)) continue;
    const key = `${tid}|${Number.isInteger(loop.source?.templateRowIndex) ? loop.source.templateRowIndex : 0}|${Number(loop.source?.rowSpan) || 0}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(loop);
  }
  result.loops = kept;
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
        label: nextLabel.length > 40 ? "Course Outcomes & Indicators (CO/CI)" : nextLabel.trim(),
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
      semanticRole: "rubric",
      label: String(region.variableLabel || finalName),
      locked: false,
      binding: "user_input",
      richText: true,
      aiConfig: {
        enabled: true,
        promptHint: "Draft this section's content as semantic HTML. Preserve the section's paragraph, list, and table structure.",
      },
      source: {
        blockId: region.anchorBlockId,
        endBlockId: paragraphIds.at(-1) ?? region.anchorBlockId,
        regionTables: tableIds,
        replacedParagraphs: paragraphIds.filter((id) => id !== region.anchorBlockId),
        sectionTitle: String(region.sectionTitle || region.variableLabel || finalName),
      },
    };
    (result.variables = result.variables ?? []).push(variable);
  }
}

// Printed signature captions can be a tabbed paragraph above the signer table.
// Keep those captions and make each signer cell one authored or managed value.
function normalizeSignatoryFields(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const roles = {
    sign_off: "prepared", program_chair_name: "reviewed", dean_name: "approved",
  };
  const designations = {
    program_chair_name: "program_chair_designation", dean_name: "dean_designation",
  };
  const removed = new Set();
  for (const field of result.variables ?? []) {
    if (removed.has(field)) continue;
    const role = roles[field.binding];
    const source = field.source;
    if (!role || !Number.isInteger(source?.rowIndex) || !Number.isInteger(source?.cellIndex)) continue;
    const table = sections.find((section) => section.blockId === source.blockId);
    if (!table || !/signature|signator/i.test(source.sectionTitle ?? "")) continue;
    const candidates = sections.flatMap((section) => {
      const rows = section.type === "table" ? section.fullRows ?? [] : [section.tabCells ?? []];
      return rows.filter((row) => row.filter((text) =>
        /^(?:prepared|reviewed|approved)(?:\s+by)?\s*[:.]?$/i.test(String(text).trim())).length >= 2)
        .map((row) => ({ section, row }));
    }).sort((left, right) =>
      Math.abs((left.section.position ?? left.section.bodyIndex ?? 0) - (table.position ?? table.bodyIndex ?? 0)) -
      Math.abs((right.section.position ?? right.section.bodyIndex ?? 0) - (table.position ?? table.bodyIndex ?? 0)));
    const caption = candidates[0]?.row[source.cellIndex];
    if (!new RegExp(`^${role}(?:\\s+by)?\\s*[:.]?$`, "i").test(String(caption ?? "").trim())) continue;
    field.label = String(caption).trim();
    const designation = (result.variables ?? []).find((candidate) =>
      candidate.binding === designations[field.binding] &&
      candidate.source?.blockId === source.blockId && candidate.source.rowIndex === source.rowIndex &&
      candidate.source.cellIndex === source.cellIndex);
    if (designation) removed.add(designation);
    if (field.binding === "sign_off") {
      for (const candidate of result.variables ?? []) {
        if (candidate !== field && candidate.binding === "sign_off" &&
          candidate.source?.blockId === source.blockId && candidate.source.rowIndex === source.rowIndex &&
          candidate.source.cellIndex === source.cellIndex) removed.add(candidate);
      }
    }
    // A signature cell is one rich-text value; printed captions remain outside it.
    delete source.paragraphIndex;
    field.richText = true;
    if (designation || source.combinedSignatory) source.combinedSignatory = true;
  }
  result.variables = (result.variables ?? []).filter((field) => !removed.has(field));
}

// Section fields replace the complete body while preserving the heading.
function normalizeSectionVariableRanges(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const key = (text) => String(text ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const headingBody = (section) => {
    if (section.type !== "paragraph" || section.inShape) return null;
    if (section.numbered && !/roman|letter/i.test(section.list?.format ?? "")) return null;
    const text = String(section.fullText ?? section.text ?? "").trim();
    return numberedOutlineHeadingBody(text) ?? text.match(/^[A-Z][.)]\s+([^:]{1,80}):?$/)?.[1] ?? null;
  };

  for (const variable of result.variables ?? []) {
    if (Number.isInteger(variable.source?.rowIndex) || Number.isInteger(variable.source?.drawingIndex)) continue;
    // Mixed resource subheadings belong inside the model's explicit region;
    // a child heading must not truncate that region during title inference.
    if (variable.resourceContent === "mixed" && variable.source?.endBlockId &&
      variable.source.endBlockId !== variable.source.blockId) continue;
    const label = numberedOutlineHeadingBody(variable.label) ?? variable.label;
    const headingIndex = sections.findIndex((section) => headingBody(section) &&
      key(headingBody(section)) === key(label));
    if (headingIndex < 0) continue;
    const heading = sections[headingIndex];
    const sourceIndex = sections.findIndex((section) => section.blockId === variable.source?.blockId);
    if (sourceIndex >= 0 && sourceIndex < headingIndex) continue;

    let endIndex = headingIndex + 1;
    for (; endIndex < sections.length; endIndex += 1) {
      const section = sections[endIndex];
      const captions = (section.tabCells ?? section.fullRows?.[0] ?? []).filter((text) =>
        /^(?:prepared|reviewed|approved)(?:\s+by)?\s*[:.]?$/i.test(String(text).trim()));
      if (headingBody(section) || captions.length >= 2) break;
      const ownedElsewhere = [...(result.variables ?? []), ...(result.loops ?? [])].some((item) =>
        item !== variable && item.source?.sectionTitle &&
        key(item.source.sectionTitle) !== key(heading.fullText ?? heading.text) &&
        (item.source.blockId === section.blockId || item.source.tableBlockId === section.blockId));
      if (ownedElsewhere) break;
    }
    if (sourceIndex >= endIndex) continue;
    const body = sections.slice(headingIndex + 1, endIndex);
    if (!body.length || body.some((section) => section.synthetic)) continue;
    if (body.some((section) => (result.loops ?? []).some((loop) => loop.source?.tableBlockId === section.blockId))) continue;
    const paragraphs = body.filter((section) => section.type === "paragraph" && !section.inShape);
    const tables = body.filter((section) => section.type === "table");
    if (!paragraphs.length && !tables.length) continue;
    variable.richText = true;
    variable.source = {
      ...variable.source,
      blockId: heading.blockId,
      endBlockId: paragraphs.at(-1)?.blockId ?? heading.blockId,
      bodyIndex: heading.bodyIndex,
      endBodyIndex: paragraphs.at(-1)?.bodyIndex ?? heading.bodyIndex,
      replacedParagraphs: paragraphs.map((section) => section.blockId),
      regionTables: tables.map((section) => section.blockId),
      sectionTitle: heading.fullText ?? heading.text,
    };
  }
}
module.exports = {
  pruneDuplicateLoops,
  pruneDuplicateLoopVariables,
  attachSyntheticCellBodyIndices,
  pruneIdenticalDuplicateVariables,
  protectMatrixLabelColumns,
  deriveOutcomeLayout,
  dedupeIdenticalLoops,
  splitOutcomeMatrixHalves,
  applyReplaceableRegions,
  normalizeSectionVariableRanges,
  normalizeSignatoryFields,
};
