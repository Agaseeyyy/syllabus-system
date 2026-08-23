const { AppError } = require("../../../shared/utils/AppError");

const ROMAN_SECTION_REGEX = /^(X{0,3})(IX|IV|V?I{1,3})[\.\)]\s+[A-Z]/i;

function isMajorSectionHeading(text) {
  if (!text) return false;
  const t = String(text).trim();
  if (ROMAN_SECTION_REGEX.test(t)) return true;
  if (/^[A-Z\s\-]{4,}$/.test(t) && t.length <= 60 && !/^\d/.test(t)) return true;
  return false;
}

function uniqueFieldName(existingNames, baseName) {
  let name = baseName;
  let n = 2;
  while (existingNames.has(name)) {
    name = `${baseName}_${n}`;
    n += 1;
  }
  existingNames.add(name);
  return name;
}

function sectionIndexFor(sections, blockId) {
  return sections.findIndex((s) => s?.blockId === blockId);
}

function labelRegionFor(sections, tableBlockId, row, col) {
  const sec = sections.find((s) => s?.blockId === tableBlockId);
  const regions = sec?.geometry?.labelRegions ?? [];
  for (const r of regions) {
    if (
      Number.isInteger(row) &&
      Number.isInteger(col) &&
      col === r.col &&
      row >= r.rowStart &&
      row <= r.rowEnd
    ) {
      return r;
    }
  }
  return null;
}

function labelColsOf(section) {
  const regions = section?.geometry?.labelRegions ?? [];
  return [...new Set(regions.map((r) => r.col))];
}

function looksLikeOutcomeMatrix(section) {
  const firstRow = section?.geometry?.texts?.[0] ?? [];
  const joined = firstRow.join(" ").toLowerCase();
  return /outcome/.test(joined) && /indicator/.test(joined);
}

function fieldBaseNameFor(headerText, colIndex, labelRegions = []) {
  const t = String(headerText ?? "").toLowerCase();
  if (/outcome/.test(t)) return "outcome";
  if (/indicator/.test(t)) return "indicator";
  // Data columns sit to the right of their label column ("Program Outcomes",
  // "Course Indicators", ...); inherit the keyword from that label.
  const owningRegion = [...labelRegions]
    .filter((r) => r.col < colIndex)
    .sort((a, b) => b.col - a.col)[0];
  const regionText = String(owningRegion?.text ?? "").toLowerCase();
  if (/outcome/.test(regionText)) return "outcome";
  if (/indicator/.test(regionText)) return "indicator";
  return `field_${colIndex}`;
}

/**
 * Deterministic post-classification validation. Enforces geometry-derived
 * invariants that the LLM classification cannot know about:
 *  - tables whose geometry has vertical label regions must be rendered with
 *    those columns protected (never rewritten per-row)
 *  - CAM-shaped matrices that the LLM missed are synthesized deterministically
 *  - cell variables may never target a vMerge continuation cell
 *  - paragraph ranges may never cross a major section heading
 *  - paragraph variables inherit their target's auto-numbering flag so the
 *    builder can avoid double numbering
 */
function validateClassification(result, semanticStructure) {
  if (!result || typeof result !== "object") {
    throw new AppError("Classification result is required", 400);
  }
  const sections = semanticStructure?.sections ?? [];
  const needsReview = [];

  result.loops = result.loops ?? [];
  result.variables = result.variables ?? [];
  result.removeBlocks = result.removeBlocks ?? [];

  // ---- 1. Loops: protect label columns, attach geometry -------------------
  for (const loop of result.loops) {
    const blockId = loop.source?.tableBlockId;
    if (!blockId) continue;
    const sec = sections.find((s) => s?.blockId === blockId);
    if (!sec?.geometry) continue;

    const labelCols = labelColsOf(sec);
    if (labelCols.length > 0) {
      const current = Array.isArray(loop.protectedColIndices)
        ? new Set(loop.protectedColIndices)
        : new Set();
      for (const c of labelCols) current.add(c);
      loop.protectedColIndices = [...current].sort((a, b) => a - b);

      const before = (loop.fields ?? []).length;
      loop.fields = (loop.fields ?? []).filter(
        (f) => !Number.isInteger(f.cellIndex) || !current.has(f.cellIndex)
      );
      if (loop.fields.length < before) {
        needsReview.push({
          kind: "loop-field-on-label-column",
          blockId,
          message: `Removed ${before - loop.fields.length} field(s) targeting merged label column(s) ${labelCols.join(", ")}.`,
        });
      }

      loop.geometry = {
        labelRegions: sec.geometry.labelRegions,
        colDrift: Boolean(sec.geometry.colDrift),
      };

      if (sec.geometry.labelRegions.some((r) => r.rowStart <= (loop.source?.templateRowIndex ?? 0))) {
        needsReview.push({
          kind: "loop-template-row-inside-label-region",
          blockId,
          message: `Template row ${loop.source?.templateRowIndex} lies inside a merged label region; verify rendering.`,
        });
      }
    }
  }

  // ---- 2. Rescue structured matrices from blanket rubric removal ----------
  result.removeBlocks = result.removeBlocks.filter((blockId) => {
    if (!String(blockId).startsWith("tbl_")) return true;
    const sec = sections.find((s) => s?.blockId === blockId);
    const hasLabelRegions =
      Array.isArray(sec?.geometry?.labelRegions) && sec.geometry.labelRegions.length > 0;
    if (!hasLabelRegions) return true;
    needsReview.push({
      kind: "table-rescued-from-removal",
      blockId,
      message: `"${blockId}" has merged label columns and was restored after being marked for removal.`,
    });
    return false;
  });

  // ---- 3. Synthesize missing matrix loops ---------------------------------
  const mappedTableIds = new Set([
    ...result.loops.map((l) => l.source?.tableBlockId).filter(Boolean),
    ...result.removeBlocks.filter((b) => String(b).startsWith("tbl_")),
  ]);
  const usedFieldNames = new Set(result.loops.flatMap((l) => (l.fields ?? []).map((f) => f.name)));

  for (const sec of sections) {
    if (sec?.type !== "table" || !sec.geometry || sec.geometryMissing) continue;
    const regions = sec.geometry.labelRegions ?? [];
    if (regions.length === 0 || mappedTableIds.has(sec.blockId)) continue;

    const labelCols = labelColsOf(sec);
    const dataCols = [];
    for (let c = 0; c < (sec.cols ?? 0); c += 1) {
      if (!labelCols.includes(c)) dataCols.push(c);
    }

    const matrixShaped =
      dataCols.length >= 2 && regions.length >= 2 && looksLikeOutcomeMatrix(sec);
    if (!matrixShaped) continue;

    const header = sec.geometry.texts?.[0] ?? [];
    const fields = dataCols.map((c) => ({
      name: uniqueFieldName(usedFieldNames, fieldBaseNameFor(header[c], c, sec.geometry.labelRegions)),
      label: String(header[c] ?? `Column ${c + 1}`).trim() || `Column ${c + 1}`,
      locked: false,
      richText: true,
      cellIndex: c,
    }));

    result.loops.push({
      name: "constructive_alignment_matrix",
      label: "Constructive Alignment Matrix",
      removable: false,
      protectedColIndices: [...labelCols].sort((a, b) => a - b),
      minRows: 4,
      maxRows: 24,
      source: { tableBlockId: sec.blockId, templateRowIndex: 0 },
      geometry: {
        labelRegions: sec.geometry.labelRegions,
        colDrift: Boolean(sec.geometry.colDrift),
      },
      fields,
      synthesized: true,
    });

    needsReview.push({
      kind: "matrix-loop-synthesized",
      blockId: sec.blockId,
      message:
        "Alignment-matrix-shaped table was not classified; a deterministic loop was generated from its merge structure. Please review the field mapping.",
    });
  }

  // ---- 4. Variables: never write into vMerge continuation cells ----------
  const mappedBlockIds = new Set([
    ...result.variables.map((v) => v.source?.blockId).filter(Boolean),
    ...result.loops.map((l) => l.source?.tableBlockId).filter(Boolean),
  ]);
  result.needsReview = (result.needsReview ?? []).filter((item) => {
    if (item.kind !== "unmapped-table" || !item.blockId) return true;
    return !mappedBlockIds.has(item.blockId);
  });

  result.variables = result.variables.filter((v) => {
    const src = v.source ?? {};
    if (!String(src.blockId ?? "").startsWith("tbl_")) return true;
    if (!Number.isInteger(src.rowIndex) || !Number.isInteger(src.cellIndex)) return true;

    const region = labelRegionFor(sections, src.blockId, src.rowIndex, src.cellIndex);
    if (!region) return true;

    needsReview.push({
      kind: "variable-dropped-merged-cell",
      blockId: src.blockId,
      variable: v.name,
      message: `"${v.name}" targeted a merged label cell (${src.blockId} r${src.rowIndex} c${src.cellIndex}); it was dropped because writing there would corrupt the vertical merge.`,
    });
    return false;
  });

  // ---- 5. Paragraph ranges stop at major headings -------------------------
  const clampRange = (obj) => {
    const src = obj.source ?? {};
    if (!String(src.blockId ?? "").startsWith("p_") || !src.endBlockId) return;
    const startIdx = sectionIndexFor(sections, src.blockId);
    const endIdx = sectionIndexFor(sections, src.endBlockId);
    if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return;

    for (let i = startIdx + 1; i <= endIdx; i += 1) {
      const s = sections[i];
      if (s?.type !== "paragraph" || !s.fullText) continue;
      if (isMajorSectionHeading(s.fullText)) {
        const prev = sections[i - 1];
        if (i - 1 > startIdx && prev?.blockId) {
          src.endBlockId = prev.blockId;
        } else {
          delete src.endBlockId;
          needsReview.push({
            kind: "paragraph-range-collapsed",
            blockId: src.blockId,
            variable: obj.name,
            message: `Range of "${obj.name}" collapsed: a major heading directly follows its start anchor.`,
          });
          return;
        }
        needsReview.push({
          kind: "paragraph-range-clamped",
          blockId: src.blockId,
          variable: obj.name,
          message: `Range of "${obj.name}" clamped at major heading "${String(s.fullText).slice(0, 40)}".`,
        });
        return;
      }
    }
  };
  for (const v of result.variables) clampRange(v);
  for (const lf of result.lockedFields ?? []) clampRange(lf);

  // ---- 6. Inherit auto-numbering flags onto variables ---------------------
  const applyAutoNumbered = (obj) => {
    const src = obj.source ?? {};
    if (!String(src.blockId ?? "").startsWith("p_")) return;
    const sec = sections.find((s) => s?.blockId === src.blockId);
    if (sec && sec.type === "paragraph") {
      obj.autoNumbered = Boolean(sec.autoNumbered);
    }
  };
  for (const v of result.variables) applyAutoNumbered(v);
  for (const lf of result.lockedFields ?? []) applyAutoNumbered(lf);

  result.needsReview = [...(result.needsReview ?? []), ...needsReview];
  return result;
}

module.exports = {
  validateClassification,
};
