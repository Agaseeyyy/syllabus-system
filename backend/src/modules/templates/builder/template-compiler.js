"use strict";

const AdmZip = require("adm-zip");
const { AppError } = require("../../../shared/utils/AppError");
const { tableBlockIndex, paragraphBlockIndex } = require("./html-parse");
const { isSyntheticTableBlockId } = require("../docx/tabular");
const { runStaticBuilderScript } = require("../docx/docbuilder-runtime");
const { extractSemanticStructure } = require("../docx/semantic-extractor");
const { attachSyntheticCellBodyIndices, deriveOutcomeLayout, normalizeSectionVariableRanges, normalizeSignatoryFields } = require("../analysis/derive/structure-phases");
const { hydrateLoopDefaults, hydrateVariableExampleContent } = require("../analysis/derive/sections");

const COMPILE_SCRIPT = "compile-slots.script.js";
const VERIFY_SCRIPT = "verify-tags.script.js";

/**
 * The rows a table loop owns: its prototype row plus the author's example rows
 * under it. Bounded by the next loop in the same table or the authored rowSpan,
 * so a table holding two matrices (program outcomes / course outcomes) trims
 * each half without eating the other. A null end means "to the last row".
 */
function loopRowBounds(rawLoops) {
  return rawLoops.map((loop) => {
    const startRow = Number.isInteger(loop?.source?.templateRowIndex)
      ? loop.source.templateRowIndex
      : null;
    if (startRow === null) return null;
    const rowSpan = Number(loop.source.rowSpan) || 0;
    let endExclusive = rowSpan > 0 ? startRow + rowSpan : null;
    for (const other of rawLoops) {
      if (other === loop || !Number.isInteger(other?.source?.templateRowIndex)) continue;
      if (other.source.tableBlockId !== loop.source.tableBlockId) continue;
      if (other.source.templateRowIndex <= startRow) continue;
      endExclusive = Math.min(endExclusive ?? other.source.templateRowIndex, other.source.templateRowIndex);
    }
    return { startRow, endExclusive };
  });
}

/**
 * Builds the slot manifest from classification metadata.
 */
function buildSlotManifest(classification) {
  const scalars = [];
  const loops = [];

  const rawVars = Array.isArray(classification?.variables) ? classification.variables : [];
  for (const v of rawVars) {
    if (!v?.name) continue;
    const isRegion =
      v.source?.keepAnchor === true ||
      Array.isArray(v.source?.replacedParagraphs) ||
      (Array.isArray(v.source?.regionTables) && v.source.regionTables.length > 0);
    const isBlock = Boolean(
      Number.isInteger(v.source?.drawingIndex) ||
      (v.source?.endBlockId && v.source.endBlockId !== v.source.blockId) ||
      (Array.isArray(v.source?.replacedParagraphs) && v.source.replacedParagraphs.length > 0) ||
      (Array.isArray(v.source?.regionTables) && v.source.regionTables.length > 0) ||
      (v.richText && String(v.source?.blockId).startsWith("p_") && !v.source?.rowIndex)
    );
    const tag = isBlock ? `s__block_${v.name}` : `s__${v.name}`;
    scalars.push({
      name: v.name,
      binding: v.binding,
      valueSource: v.valueSource,
      tag,
      type: isBlock ? "blockText" : "inlineText",
      richText: Boolean(v.richText),
      defaultAlignment: v.defaultAlignment,
      drawing: Number.isInteger(v.source?.drawingIndex),
      locked: Boolean(v.locked),
      // A region's blockId is the section heading the author wrote to anchor it
      // (see the replaceableRegions contract), so the heading stays and the
      // placeholder goes below it.
      keepAnchor: isRegion,
      source: v.source,
    });

    const cleanupSources = Array.isArray(v.source?.preparedContinuationSources)
      ? v.source.preparedContinuationSources
      : [];
    for (let index = 0; index < cleanupSources.length; index += 1) {
      const source = cleanupSources[index];
      if (!source?.blockId || !Number.isInteger(source.rowIndex) || !Number.isInteger(source.cellIndex)) {
        throw new AppError(`Prepared-signatory cleanup anchor ${index + 1} for '${v.name}' is not an exact table cell.`, 422);
      }
      const name = `__${v.name}_prepared_cleanup_${index + 1}`;
      scalars.push({
        name,
        tag: `s__${name}`,
        type: "inlineText",
        valueSource: "template",
        richText: false,
        locked: false,
        cleanupOnly: true,
        source,
      });
    }
  }

  const rawLoops = Array.isArray(classification?.loops) ? classification.loops : [];
  const bounds = loopRowBounds(rawLoops);
  for (let i = 0; i < rawLoops.length; i += 1) {
    const l = rawLoops[i];
    if (!l?.name) continue;
    loops.push({
      name: l.name,
      binding: l.binding,
      valueSource: l.valueSource,
      requirementPeriodContinuations: l.requirementPeriodContinuations,
      tag: `s__loop_${l.name}`,
      type: "tableLoop",
      source: l.source,
      rowBounds: bounds[i],
      preserveRows: Array.isArray(l.templateRows) && (
        l.binding === "grading_system" ||
        l.binding === "course_requirements" && l.valueSource === "calendar"
      ),
      fields: (l.fields || []).map((f) => ({
        name: f.name,
        binding: f.binding,
        valueSource: f.valueSource,
        cellIndex: f.cellIndex,
        locked: Boolean(f.locked),
        richText: Boolean(f.richText),
        defaultAlignment: f.defaultAlignment,
      })),
    });
  }

  return {
    version: 1,
    slots: {
      scalars,
      loops,
    },
    removeBlocks: classification.removeBlocks || [],
    removeBodyIndices: classification.removeBodyIndices || [],
    breakBeforeBodyIndex: classification.breakBeforeBodyIndex,
  };
}

/**
 * Builds the JSON argument for compile-slots.script.js. Every decision the
 * generated-source compiler used to inline per slot (table/row/cell/paragraph
 * indexes, ordering, cut bounds) is resolved here as plain data, and the
 * builder program is a static loop over it.
 */
function buildCompilerArgument(sourcePath, outputPath, manifest) {
  // Table loops: descending by row, because a loop trims the author rows under
  // its prototype row and that would shift every loop below it in the table.
  const orderedLoops = [...manifest.slots.loops].sort((a, b) => {
    const aRow = a.rowBounds?.startRow ?? -1;
    const bRow = b.rowBounds?.startRow ?? -1;
    return bRow - aRow;
  });
  const loops = [];
  for (const loop of orderedLoops) {
    const rowBounds = loop.rowBounds;
    if (!rowBounds) continue;
    loops.push({
      tag: loop.tag,
      tblIdx: tableBlockIndex(loop.source?.tableBlockId ?? 0),
      startRow: rowBounds.startRow,
      preserveRows: Boolean(loop.preserveRows),
      dropFrom: Number.isInteger(rowBounds.endExclusive)
        ? rowBounds.endExclusive - 1
        : null,
      fieldCells: (loop.fields || [])
        .map((f) => f.cellIndex)
        .filter((c) => Number.isInteger(c)),
    });
  }

  // Block scalars sorted descending by start paragraph index so earlier
  // deletions do not shift indices.
  const drawingScalars = manifest.slots.scalars.filter((s) => Number.isInteger(s.source?.drawingIndex));
  const managedGradingLoop = manifest.slots.loops.find((loop) => loop.binding === "grading_system" && loop.valueSource === "grading" && loop.source?.tableBlockId);
  const blockScalars = manifest.slots.scalars.filter((s) => s.type === "blockText" && !Number.isInteger(s.source?.drawingIndex));
  blockScalars.sort((a, b) => {
    const aIdx = paragraphBlockIndex(a.source?.blockId ?? 0);
    const bIdx = paragraphBlockIndex(b.source?.blockId ?? 0);
    return bIdx - aIdx;
  });
  const blockScalarArgs = blockScalars.map((scalar) => {
    const startIdx = paragraphBlockIndex(scalar.source?.blockId ?? 0);
    return {
      tag: scalar.tag,
      initText: `{{${scalar.name}}}`,
      ...(Number.isInteger(scalar.source?.bodyIndex) ? { bodyIndex: scalar.source.bodyIndex } : {}),
      ...(Number.isInteger(scalar.source?.endBodyIndex) ? { endBodyIndex: scalar.source.endBodyIndex } : {}),
      startIdx,
      endIdx: scalar.source?.endBlockId
        ? paragraphBlockIndex(scalar.source.endBlockId)
        : startIdx,
      regionTables: (
        Array.isArray(scalar.source?.regionTables) ? scalar.source.regionTables : []
      )
        .map(tableBlockIndex)
        .sort((a, b) => b - a),
      keepAnchor: Boolean(scalar.keepAnchor),
    };
  });

  // Inline scalars split into table cells vs paragraph targets.
  const inlineScalars = manifest.slots.scalars.filter((s) => s.type === "inlineText");
  const tableCellScalars = [];
  const paragraphScalarsByTarget = new Map();

  for (const scalar of inlineScalars) {
    const isSynthetic = isSyntheticTableBlockId(scalar.source?.blockId || scalar.source?.tableBlockId);
    const isTableCell = !isSynthetic && Boolean(
      (scalar.source?.blockId && String(scalar.source.blockId).startsWith("tbl_")) ||
      (scalar.source?.tableBlockId && String(scalar.source.tableBlockId).startsWith("tbl_")) ||
      (!isSynthetic && Number.isInteger(scalar.source?.rowIndex) && !Number.isInteger(scalar.source?.bodyIndex))
    );

    if (isTableCell) {
      tableCellScalars.push(scalar);
    } else {
      if (isSynthetic && !Number.isInteger(scalar.source?.bodyIndex)) {
        throw new AppError(`Synthetic table cell for '${scalar.name}' has no exact source paragraph index. Retry template analysis.`, 422);
      }
      const targetKey = Number.isInteger(scalar.source?.bodyIndex)
        ? `body_${scalar.source.bodyIndex}`
        : `block_${paragraphBlockIndex(scalar.source?.blockId ?? 0)}`;
      if (!paragraphScalarsByTarget.has(targetKey)) {
        paragraphScalarsByTarget.set(targetKey, []);
      }
      paragraphScalarsByTarget.get(targetKey).push(scalar);
    }
  }

  const tableCellArgs = tableCellScalars.map((scalar) => {
    const cellIdx = scalar.source?.cellIndex ?? 0;
    const cellEndIdx = scalar.source?.cellEndIndex;
    return {
      tag: scalar.tag,
      tblIdx: tableBlockIndex(scalar.source?.blockId || scalar.source?.tableBlockId || 0),
      rowIdx: scalar.source?.rowIndex ?? 0,
      cellIdx,
      paragraphIndex: scalar.source?.paragraphIndex,
      cellEndIdx: Number.isInteger(cellEndIdx) && cellEndIdx > cellIdx ? cellEndIdx : null,
    };
  });

  const paragraphScalars = [];
  for (const [targetKey, group] of paragraphScalarsByTarget.entries()) {
    const isTabular = group.length > 1 || group.some((s) => Number.isInteger(s.source?.cellIndex));
    const target = {
      targetKind: targetKey.startsWith("body_") ? "body" : "block",
      targetIndex: Number(targetKey.replace(/^(?:body|block)_/, "")),
    };
    if (isTabular) {
      paragraphScalars.push({
        ...target,
        mode: "tabular",
        cellSlots: group.map((s) => ({
          cellIndex: Number.isInteger(s.source?.cellIndex)
            ? s.source.cellIndex - (s.source.tabularNumberingOffset ?? 0)
            : 0,
          tag: s.tag,
        })),
      });
    } else {
      paragraphScalars.push({ ...target, mode: "inline", tag: group[0].tag });
    }
  }

  // Removals (removeBlocks and removeBodyIndices). A tab-grid cell that owns a
  // slot also owns the paragraphs its content wrapped into (validated per cell
  // during derive). Deleting them alongside the other body removals, guarded to
  // paragraph elements in the script, is what keeps the author's overflow line
  // out of the compiled template.
  const inlineSlotBodyIndices = new Set(
    inlineScalars
      .map((scalar) => scalar.source?.bodyIndex)
      .filter(Number.isInteger),
  );
  const continuationBodyIndices = new Set();
  for (const scalar of inlineScalars) {
    for (const bodyIdx of scalar.source?.continuationBodyIndices ?? []) {
      if (!Number.isInteger(bodyIdx)) continue;
      if (inlineSlotBodyIndices.has(bodyIdx)) {
        throw new AppError(
          `Slot ${scalar.tag} claims body paragraph ${bodyIdx} as its continuation, but a slot is anchored there.`,
          422,
        );
      }
      continuationBodyIndices.add(bodyIdx);
    }
  }

  return {
    sourcePath,
    outputPath,
    breakBeforeBodyIndex: manifest.breakBeforeBodyIndex,
    loops,
    blockScalars: blockScalarArgs,
    tableCellScalars: tableCellArgs,
    paragraphScalars,
    drawingScalars: drawingScalars.map((scalar) => ({
      tag: scalar.tag,
      drawingIndex: scalar.source.drawingIndex,
      startParagraphIndex: scalar.source.drawingParagraphIndex ?? 0,
      endParagraphIndex: scalar.source.drawingEndParagraphIndex ?? scalar.source.drawingParagraphIndex ?? 0,
      ...(scalar.binding === "grading_computation" && scalar.valueSource === "grading" && managedGradingLoop
        ? { gradingTableIndex: tableBlockIndex(managedGradingLoop.source.tableBlockId) } : {}),
    })).sort((left, right) => right.startParagraphIndex - left.startParagraphIndex),
    removeTables: (manifest.removeBlocks || [])
      .filter((id) => String(id).startsWith("tbl_"))
      .map(tableBlockIndex)
      .sort((a, b) => b - a),
    removeParagraphs: (manifest.removeBlocks || [])
      .filter((id) => String(id).startsWith("p_"))
      .map(paragraphBlockIndex)
      .sort((a, b) => b - a),
    removeBody: [...(manifest.removeBodyIndices || [])]
      .filter(Number.isInteger)
      .filter((bIdx) => !continuationBodyIndices.has(bIdx))
      .sort((a, b) => b - a),
    continuationBody: [...continuationBodyIndices].sort((a, b) => b - a),
  };
}

/**
 * Builds the JSON argument for verify-tags.script.js.
 */
function buildVerifyArgument(compiledPath, expectedTags) {
  return { compiledPath, expectedTags };
}

/**
 * Compiles an unmarked DOCX template into a semantic-slot tagged DOCX template.
 *
 * @param {string} sourcePath - Absolute path to original unmarked DOCX.
 * @param {string} outputPath - Absolute path where compiled DOCX will be written.
 * @param {Object} classification - Structure classification containing variables, loops, removeBlocks.
 * @returns {Promise<{ compiledPath: string, manifest: Object }>}
 */
async function compileTemplateDocument(sourcePath, outputPath, classification) {
  if (!sourcePath) {
    throw new AppError("No source path provided for template compilation.", 400);
  }

  // Refresh geometry from the source for saved mappings and configure previews
  // as well as new analysis. Extractor paragraph IDs include table paragraphs;
  // Builder body indices are the stable address used during document edits.
  const semantic = await extractSemanticStructure(sourcePath);
  // Refresh source layout at the save boundary too, including older mappings
  // whose configuration payload omitted the analysis-derived layout flag.
  deriveOutcomeLayout(classification, semantic);
  hydrateLoopDefaults({ loops: (classification.loops ?? []).filter(loop =>
    loop.binding === "grading_system" || loop.binding === "course_requirements" && loop.valueSource === "calendar"
  ) }, semantic);
  hydrateVariableExampleContent({ variables: (classification.variables ?? []).filter(field => field.binding === "grading_computation") }, semantic);
  attachSyntheticCellBodyIndices(classification, semantic);
  normalizeSectionVariableRanges(classification, semantic);
  normalizeSignatoryFields(classification, semantic);
  for (const variable of classification.variables ?? []) {
    const first = semantic.sections.find((section) => section.blockId === variable.source?.blockId);
    if (first?.type !== "paragraph" || first.inShape) continue;
    variable.source.bodyIndex = first.bodyIndex;
    const last = semantic.sections.find((section) => section.blockId === variable.source?.endBlockId);
    if (last?.type === "paragraph" && !last.inShape) variable.source.endBodyIndex = last.bodyIndex;
  }
  const textKey = text => String(text ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const courseHeading = semantic.sections.find(section => !section.inShape &&
    /course\s+information/i.test(section.type === "table"
      ? (section.headerTexts ?? []).join(" ") : section.fullText ?? section.text ?? ""));
  const followingTitles = new Set((classification.loops ?? []).map(loop => textKey(loop.source?.sectionTitle)).filter(Boolean));
  const nextHeading = courseHeading && semantic.sections.find(section => section.type === "paragraph" && !section.inShape &&
    section.bodyIndex > (courseHeading.bodyIndex ?? courseHeading.position) &&
    (followingTitles.has(textKey(section.fullText ?? section.text)) ||
      /^\s*(?:[IVXLCDM]+|\d+)[.)]\s+\S/i.test(section.fullText ?? section.text ?? "")));
  if (nextHeading) classification.breakBeforeBodyIndex = nextHeading.bodyIndex;
  const manifest = buildSlotManifest(classification);

  // 1. Run the static compilation script with the slot geometry as data
  await runStaticBuilderScript(
    COMPILE_SCRIPT,
    buildCompilerArgument(sourcePath, outputPath, manifest),
    sourcePath,
  );

  // 2. Embed slot manifest in customXml/syllabus-slots.json
  try {
    const zip = new AdmZip(outputPath);
    zip.addFile(
      "customXml/syllabus-slots.json",
      Buffer.from(JSON.stringify(manifest, null, 2), "utf8")
    );
    zip.writeZip();
  } catch (zipErr) {
    console.warn("[compileTemplateDocument] Warning: Failed to embed customXml:", zipErr.message);
  }

  // 3. Verification pass: reopen compiled DOCX in Document Builder
  const expectedTags = [
    ...manifest.slots.scalars.map((s) => s.tag),
    ...manifest.slots.loops.map((l) => l.tag),
  ];

  const stdout = await runStaticBuilderScript(
    VERIFY_SCRIPT,
    buildVerifyArgument(outputPath, expectedTags),
    outputPath,
  );

  const match = String(stdout).match(/VERIFY_RESULT:(\{.*\})/);
  if (!match) {
    throw new AppError("Template verification failed: no output from Document Builder.", 500);
  }

  const verifyResult = JSON.parse(match[1]);
  if (verifyResult.missing && verifyResult.missing.length > 0) {
    throw new AppError(
      `Template compilation failed verification. Missing tags: ${verifyResult.missing.join(", ")}`,
      422
    );
  }

  return {
    compiledPath: outputPath,
    manifest,
  };
}

module.exports = {
  compileTemplateDocument,
  buildSlotManifest,
  buildCompilerArgument,
  buildVerifyArgument,
};
