const { hydrateLoopDefaults } = require("./loop-defaults");
const { addSignatureVariables } = require("./signature-detector");
const {
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_DEFAULT_MIN_ROWS,
  ROW_CONDITION_RULES,
} = require("../utils/constants");
const {
  normalizeName,
  singularizeLabel,
  singularizeName,
  uniqueFieldName,
  uniqueLoopName,
} = require("./naming");

function enrichClassification(result, semanticStructure) {
  pruneDuplicateLoops(result);
  pruneDuplicateLoopVariables(result);
  pruneDuplicateVariables(result);
  resolveDuplicateVariableNames(result, semanticStructure);
  addMissedTableLoops(result, semanticStructure);
  addMissedListLoops(result, semanticStructure);
  snapListLoopsToListGroups(result, semanticStructure);
  nestChildListLoops(result, semanticStructure);
  mergeSplitListLoops(result, semanticStructure);
  addSignatureVariables(result, semanticStructure);
  correctTemplateRowIndices(result, semanticStructure);
  pruneTableLoopsOverVariableRows(result, semanticStructure);
  pruneUnnamedColumnLoops(result);
  addMissedRowBlockLoops(result, semanticStructure);
  splitTableSubSections(result, semanticStructure);
  pruneDuplicateLoops(result);
  pruneFrontMatterLoops(result, semanticStructure);
  addMissedTableVariables(result, semanticStructure);
  collapseAdjacentListLoops(result, semanticStructure);
  collapseTableSections(result, semanticStructure);
  expandContentRangeVariables(result, semanticStructure);
  pruneLoopsInsideRangeVariables(result, semanticStructure);
  renameFieldsFromSubHeaders(result, semanticStructure);
  pruneUnavailableTableFields(result, semanticStructure);
  pruneGridSpanConflicts(result, semanticStructure);
  addRowConditionControlFields(result, semanticStructure);
  propagateVariableSources(result, semanticStructure);
  attachVariableSectionTitles(result, semanticStructure);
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
  const sections = semanticStructure.sections ?? [];

  for (const variable of result.variables ?? []) {
    if (!seen[variable.name]) {
      seen[variable.name] = 1;
      resolved.push({ ...variable });
    } else {
      seen[variable.name] += 1;
      const existingNames = resolved.map((v) => v.name);
      resolved.push({
        ...variable,
        name: deriveDuplicateVariableName(variable, sections, existingNames),
      });
    }
  }

  result.variables = resolved;
}


/**
 * Try up to three sources for a unique replacement name before falling back to
 * `${variable.name}_section` with a numeric suffix if still colliding:
 * 1. Parenthetical from label: "Course Name (Title)" → `course_name_title`
 * 2. Uppercase label prefix from section text: "COURSE NAME : Web Systems…"
 * 3. First text cluster in the section that isn't a label
 */
function deriveDuplicateVariableName(variable, sections, existingNames) {
  const blockId = variable.source?.blockId;
  const section = blockId ? sections.find((s) => s.blockId === blockId) : null;

  const labelSuffix = variable.label?.match(/\((.+?)\)/)?.[1];
  if (labelSuffix) {
    const baseName = normalizeName(labelSuffix);
    const candidate = `${variable.name}_${baseName}`;
    if (!existingNames.includes(candidate)) return candidate;
  }

  if (section) {
    const text = section.fullText ?? section.text ?? "";
    const labelMatch = text.match(/^([A-Z\s&/,-]+?)\s*:/);
    if (labelMatch) {
      const candidate = normalizeName(labelMatch[1].trim());
      if (candidate !== variable.name && !existingNames.includes(candidate)) {
        return candidate;
      }
    }

    const clusters = section.textClusters;
    if (Array.isArray(clusters) && clusters.length > 1) {
      const clusterLabel = String(clusters[0] ?? "").trim();
      if (clusterLabel && !clusterLabel.startsWith(":")) {
        const candidate = normalizeName(clusterLabel);
        if (candidate !== variable.name && !existingNames.includes(candidate)) {
          return candidate;
        }
      }
    }
  }

  return uniqueFieldName(existingNames, `${variable.name}_section`);
}

function pruneDuplicateLoops(result) {
  const seenByTableAndRow = new Map();
  const kept = [];
  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) {
      kept.push(loop);
      continue;
    }

    const rowIndex = Number.isInteger(loop.source?.templateRowIndex)
      ? loop.source.templateRowIndex
      : 0;
    const key = `${tableBlockId}:${rowIndex}`;

    const existing = seenByTableAndRow.get(key);
    if (!existing) {
      seenByTableAndRow.set(key, loop);
      kept.push(loop);
      continue;
    }

    const moreFields =
      (loop.fields?.length ?? 0) > (existing.fields?.length ?? 0);
    if (moreFields) {
      kept.splice(kept.indexOf(existing), 1, loop);
      seenByTableAndRow.set(key, loop);
    }
  }
  result.loops = kept;
}

function pruneGridSpanConflicts(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) continue;

    const table = sections.find(
      (section) => section.blockId === tableBlockId,
    );
    if (!table || !Array.isArray(table.rawCellGridSpans)) continue;

    const rowIndex = Number.isInteger(loop.source.templateRowIndex)
      ? loop.source.templateRowIndex
      : 1;
    const spans = table.rawCellGridSpans[rowIndex];
    if (!Array.isArray(spans)) continue;

    const expandedToRaw = [];
    for (let raw = 0; raw < spans.length; raw++) {
      for (let g = 0; g < spans[raw]; g++) {
        expandedToRaw.push(raw);
      }
    }

    const claimedRawCells = new Set();
    loop.fields = (loop.fields ?? []).filter((field) => {
      if (!Number.isInteger(field.cellIndex) || field.cellIndex < 0) return true;
      if (field.cellIndex >= expandedToRaw.length) return false;
      const rawIdx = expandedToRaw[field.cellIndex];
      if (claimedRawCells.has(rawIdx)) return false;
      claimedRawCells.add(rawIdx);
      return true;
    });
  }

  result.loops = (result.loops ?? []).filter(
    (loop) => (loop.fields ?? []).length > 0,
  );
}

function addMissedListLoops(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const sectionOrder = sections.map((s) => s.blockId);
  const covered = new Set();

  for (const loop of result.loops ?? []) {
    const source = loop.source;
    if (source?.tableBlockId) {
      covered.add(source.tableBlockId);
    }
    if (source?.startBlockId && source?.endBlockId) {
      const startIdx = sectionOrder.indexOf(source.startBlockId);
      const endIdx = sectionOrder.indexOf(source.endBlockId);
      if (startIdx !== -1 && endIdx !== -1) {
        for (let i = startIdx; i <= endIdx; i++) {
          covered.add(sectionOrder[i]);
        }
      }
    }
  }

  for (const group of semanticStructure.listGroups ?? []) {
    if (
      covered.has(group.startBlockId) ||
      covered.has(group.endBlockId) ||
      groupContainsOnlyTemplateTags(group) ||
      groupLooksLikeLabelValueFields(group)
    ) {
      continue;
    }

    const label = nearbyListLabel(sections, group);
    const baseName = normalizeName(label || group.id);
    const existing = (result.loops ?? []).find(
      (loop) =>
        loop.name === baseName &&
        loop.source?.startBlockId &&
        loop.source?.endBlockId,
    );
    if (existing) {
      existing.source.endBlockId = group.endBlockId;
      continue;
    }

    const name = uniqueLoopName(result, baseName);
    const fieldName = singularizeName(name);

    result.loops.push({
      name,
      label,
      source: {
        startBlockId: group.startBlockId,
        endBlockId: group.endBlockId,
        loopOver: "list",
      },
      minRows: TEMPLATE_DEFAULT_MIN_ROWS,
      maxRows: TEMPLATE_DEFAULT_MAX_ROWS,
      fields: [
        {
          name: fieldName,
          label: label ? singularizeLabel(label) : "Item",
          locked: false,
        },
      ],
      reason: "Detected repeated list items in the DOCX structure.",
    });
  }
}

function nestChildListLoops(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const blockLoops = (result.loops ?? []).filter(
    (loop) => loop.source?.startBlockId && loop.source?.endBlockId,
  );
  if (blockLoops.length === 0) return;

  const sectionOrder = sections.map((s) => s.blockId);

  for (const loop of blockLoops) {
    if (loop.nestedLoops?.length) continue;

    const startIdx = sectionOrder.indexOf(loop.source.startBlockId);
    const endIdx = sectionOrder.indexOf(loop.source.endBlockId);
    if (startIdx === -1 || endIdx === -1) continue;

    const parentSections = sections.slice(startIdx, endIdx + 1);
    if (parentSections.length < 2) continue;

    const listItems = parentSections.filter(
      (s) => s.type === "paragraph" && s.list,
    );
    if (listItems.length === 0) continue;

    const parentIndent = getParagraphLeftIndent(listItems[listItems.length - 1]);
    if (parentIndent === null) continue;

    const childParagraphs = parentSections.filter((s) => {
      if (s.type !== "paragraph" || s.list) return false;
      const indent = getParagraphLeftIndent(s);
      return indent !== null && indent > parentIndent;
    });

    if (childParagraphs.length === 0) continue;

    const hasTemplateTags = childParagraphs.some((s) => {
      const text = s.fullText ?? s.text ?? "";
      return /\{[#/]?[\w]+\}/.test(text);
    });
    if (!hasTemplateTags) continue;

    const childStart = childParagraphs[0].blockId;
    const childEnd = childParagraphs[childParagraphs.length - 1].blockId;

    const childLabel = extractChildListLabel(childParagraphs);
    const childBaseName = normalizeName(childLabel || `${loop.name}_sub_items`);
    const childName = uniqueLoopName(result, childBaseName);
    const childFieldName = singularizeName(childName);

    const nestedLoop = {
      name: childName,
      label: childLabel,
      source: {
        startBlockId: childStart,
        endBlockId: childEnd,
        loopOver: "list",
      },
      minRows: 0,
      maxRows: childParagraphs.length + 5,
      fields: [
        {
          name: childFieldName,
          label: childLabel ? singularizeLabel(childLabel) : "Sub Item",
          locked: false,
        },
      ],
      reason: "Detected nested child items under parent list.",
    };

    loop.nestedLoops = [nestedLoop];
  }
}


/**
 * The LLM sometimes guesses block ranges for list loops instead of reusing the
 * listGroups values provided in the document map (e.g. it can span a whole
 * section instead of one list). Snap every block loop onto the detected list
 * group that best matches its range, and drop loops whose range cannot map to
 * a list and crosses non-paragraph content (the tag applicator cannot wrap
 * mixed paragraph/table ranges).
 */
function snapListLoopsToListGroups(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const sectionOrder = sections.map((s) => s.blockId);
  const groups = semanticStructure.listGroups ?? [];
  if (groups.length === 0) return;

  const kept = [];
  for (const loop of result.loops ?? []) {
    const source = loop.source;
    if (!source?.startBlockId || !source?.endBlockId) {
      kept.push(loop);
      continue;
    }

    const startIdx = sectionOrder.indexOf(source.startBlockId);
    const endIdx = sectionOrder.indexOf(source.endBlockId);
    const target =
      groups.find((group) => group.startBlockId === source.startBlockId) ??
      pickContainedListGroup(groups, sectionOrder, startIdx, endIdx, source.startBlockId);

    if (target) {
      source.startBlockId = target.startBlockId;
      const targetEndIdx = sectionOrder.indexOf(target.endBlockId);
      if (endIdx === -1 || targetEndIdx > endIdx) {
        source.endBlockId = target.endBlockId;
      }
      kept.push(loop);
      continue;
    }

    if (
      startIdx !== -1 &&
      endIdx !== -1 &&
      endIdx >= startIdx &&
      sections.slice(startIdx, endIdx + 1).some((s) => s.type !== "paragraph")
    ) {
      continue;
    }

    kept.push(loop);
  }

  result.loops = kept;
}

function pickContainedListGroup(groups, sectionOrder, startIdx, endIdx, _startBlockId) {
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return null;

  const contained = groups
    .map((group) => ({
      group,
      start: sectionOrder.indexOf(group.startBlockId),
      end: sectionOrder.indexOf(group.endBlockId),
    }))
    .filter(
      (entry) =>
        entry.start !== -1 &&
        entry.end !== -1 &&
        entry.start >= startIdx &&
        entry.end <= endIdx,
    );

  if (contained.length === 0) return null;
  if (contained.length === 1) return contained[0].group;

  return contained.sort((a, b) => {
    const distA = Math.abs(a.start - startIdx);
    const distB = Math.abs(b.start - startIdx);
    return distA - distB || b.end - a.end;
  })[0].group;
}

/**
 * Adjacent list loops with the same Word numId and a gap ≤ 5 paragraphs between
 * them likely come from a single list that the AI model split across a heading.
 * Merge them back into one loop covering the full range so the compiled DOCX
 * uses the correct original name instead of AI-invented _1/_2 suffixes.
 */
function mergeSplitListLoops(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const sectionOrder = sections.map((s) => s.blockId);

  const listLoops = (result.loops ?? []).filter(
    (loop) =>
      loop.source?.startBlockId &&
      loop.source?.endBlockId &&
      loop.source?.loopOver === "list",
  );
  if (listLoops.length < 2) return;

  const ranges = listLoops
    .map((loop) => ({
      loop,
      startIdx: sectionOrder.indexOf(loop.source.startBlockId),
      endIdx: sectionOrder.indexOf(loop.source.endBlockId),
    }))
    .filter((r) => r.startIdx !== -1 && r.endIdx !== -1)
    .sort((a, b) => a.startIdx - b.startIdx);

  const groups = [];
  let currentGroup = [ranges[0]];

  for (let i = 1; i < ranges.length; i++) {
    const prev = currentGroup[currentGroup.length - 1];
    const next = ranges[i];
    const gap = next.startIdx - prev.endIdx;

    if (gap >= 1 && gap <= 5) {
      const gapSections = sections.slice(prev.endIdx + 1, next.startIdx);
      const hasHeadingInGap = gapSections.some((s) =>
        looksLikeHeading((s.fullText ?? s.text ?? "").trim()),
      );
      if (!hasHeadingInGap) {
        const endNumId = sections[prev.endIdx]?.list?.numId;
        const startNumId = sections[next.startIdx]?.list?.numId;
        if (endNumId && startNumId && endNumId === startNumId) {
          currentGroup.push(next);
          continue;
        }
      }
    }

    groups.push(currentGroup);
    currentGroup = [next];
  }
  groups.push(currentGroup);

  const mergedLoops = [];
  for (const group of groups) {
    if (group.length === 1) {
      mergedLoops.push(group[0].loop);
      continue;
    }

    const startIdx = group[0].startIdx;
    const endIdx = group[group.length - 1].endIdx;
    const startBlockId = sectionOrder[startIdx];
    const endBlockId = sectionOrder[endIdx];

    const mergedName = resolveMergedLoopName(group.map((r) => r.loop.name));
    const splitNames = new Set(group.map((r) => r.loop.name));
    const allFields = [];
    const seenFieldNames = new Set();
    for (const r of group) {
      for (const field of r.loop.fields ?? []) {
        if (seenFieldNames.has(field.name)) continue;
        if (splitNames.has(field.name)) continue;
        seenFieldNames.add(field.name);
        allFields.push(field);
      }
    }

    mergedLoops.push({
      ...group[0].loop,
      name: mergedName,
      source: {
        ...group[0].loop.source,
        startBlockId,
        endBlockId,
      },
      fields: allFields,
    });
  }

  const nonListLoops = (result.loops ?? []).filter(
    (loop) => !listLoops.includes(loop),
  );
  result.loops = [...nonListLoops, ...mergedLoops];
}


/**
 * Derive a single name for merged loops: strip _N suffixes, check for common
 * prefix, or fall back to the first name.  Prioritises the common base so the
 * compiled DOCX name matches what edit-forms expect.
 */
function resolveMergedLoopName(names) {
  const stripped = names.map((n) => n.replace(/_\d+$/, ""));
  const unique = [...new Set(stripped)];
  if (unique.length === 1) return unique[0];

  const words = names[0].split("_");
  let prefixLen = 0;
  for (let i = 0; i < words.length; i++) {
    if (names.every((n) => n.split("_")[i] === words[i])) prefixLen++;
    else break;
  }
  if (prefixLen >= 1) return words.slice(0, prefixLen).join("_");

  return names[0];
}

function getParagraphLeftIndent(section) {
  const html = section.fullHtml || "";
  const cssMatch = html.match(/padding-left:\s*(\d+)px/);
  if (cssMatch) return parseInt(cssMatch[1], 10);

  const xmlMatch = html.match(/<w:ind\b[^>]*w:left="(\d+)"/);
  return xmlMatch ? parseInt(xmlMatch[1], 10) : null;
}

function extractChildListLabel(childParagraphs) {
  for (const para of childParagraphs) {
    const text = para.fullText || para.text || "";
    const match = text.match(/^[\d.]+\.\s*/);
    if (match) {
      return text.replace(match[0], "").substring(0, 40).trim();
    }
  }
  return childParagraphs[0]?.fullText?.substring(0, 40)?.trim() || "";
}

function addMissedTableLoops(result, semanticStructure) {
  const coveredTables = new Set(
    (result.loops ?? [])
      .map((loop) => loop.source?.tableBlockId)
      .filter(Boolean),
  );

  const sections = semanticStructure.sections ?? [];
  for (const section of sections) {
    if (
      section.type !== "table" ||
      coveredTables.has(section.blockId) ||
      !section.repeatable ||
      !Array.isArray(section.headerTexts) ||
      section.headerTexts.length < 2
    ) {
      continue;
    }

    const label = nearbyTableLabel(sections, section);
    const name = uniqueLoopName(result, normalizeName(label || section.blockId));
    const prototypeRow = section.fullRows?.[1] ?? section.cellPreview?.[1] ?? [];
    const headers = section.headerTexts.slice(
      0,
      Array.isArray(prototypeRow) && prototypeRow.length > 0
        ? prototypeRow.length
        : section.headerTexts.length,
    );

    result.loops.push({
      name,
      label,
      source: {
        tableBlockId: section.blockId,
        templateRowIndex: 1,
        loopOver: "row",
      },
      minRows: TEMPLATE_DEFAULT_MIN_ROWS,
      maxRows: TEMPLATE_DEFAULT_MAX_ROWS,
      fields: headers.map((header, cellIndex) => ({
        name: uniqueFieldName(
          section.headerTexts.slice(0, cellIndex).map(normalizeName),
          normalizeName(header || `column_${cellIndex + 1}`),
        ),
        label: header,
        cellIndex,
        locked: false,
      })),
      reason: "Detected a repeatable table in the DOCX structure.",
    });
  }
}

const { isTrueColumnHeaderRow } = require("../structure/field-helpers");

function correctTemplateRowIndices(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) continue;
    if (!Number.isInteger(loop.source.templateRowIndex)) continue;

    const table = sections.find((s) => s.blockId === tableBlockId);
    if (!table) continue;

    const rows = table.fullRows ?? table.cellPreview ?? [];
    let idx = loop.source.templateRowIndex;

    const isHeader0 = isTrueColumnHeaderRow(rows[0]);
    if (!isHeader0 && idx > 0) {
      // Matrix tables starting at Row 0 or sub-block loops
      while (idx > 0) {
        const prevRow = rows[idx - 1];
        if (!Array.isArray(prevRow)) break;
        const nonLabelFields = (loop.fields ?? []).filter((f) => Number.isInteger(f.cellIndex));
        const hasFieldData = nonLabelFields.some((f) => {
          const text = String(prevRow[f.cellIndex] ?? "").trim();
          return text.length > 0;
        });
        if (hasFieldData) {
          idx--;
        } else {
          break;
        }
      }
    } else {
      while (idx < rows.length - 1) {
        const row = rows[idx];
        if (!Array.isArray(row)) break;

        const nonEmpty = row.filter((c) => (c || "").trim().length > 0);
        const isTitleBanner = nonEmpty.length <= 1 && Math.max(0, ...nonEmpty.map((c) => c.trim().length)) > 20;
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

/**
 * A table loop replaces the prototype row and deletes every row below it.
 * If the LLM also placed standalone variables in rows at or below the loop
 * row of the same table, the loop would silently destroy those fields, so
 * drop the loop and keep the table static.
 */
function pruneTableLoopsOverVariableRows(result) {
  const rowsByTable = new Map();
  for (const variable of result.variables ?? []) {
    const source = variable.source;
    if (!source?.blockId || !source.blockId.startsWith("tbl_")) continue;
    if (!Number.isInteger(source.rowIndex)) continue;
    if (!rowsByTable.has(source.blockId)) rowsByTable.set(source.blockId, []);
    rowsByTable.get(source.blockId).push(source.rowIndex);
  }
  if (rowsByTable.size === 0) return;

  result.loops = (result.loops ?? []).filter((loop) => {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) return true;
    const rows = rowsByTable.get(tableBlockId);
    if (!rows?.length) return true;
    const rowIndex = loop.source?.templateRowIndex;
    if (!Number.isInteger(rowIndex)) return true;
    return !rows.some((row) => row >= rowIndex);
  });
}

/**
 * When the LLM cannot map a table's columns it falls back to generated
 * `column_N` field names. A loop whose fields are mostly unnamed is not
 * usable as repeatable data (the system cannot bind values to it), and
 * wrapping the table would delete its static rows. Keep such tables static.
 */
function pruneUnnamedColumnLoops(result) {
  result.loops = (result.loops ?? []).filter((loop) => {
    const fields = loop.fields ?? [];
    if (fields.length < 2) return true;

    const unnamed = fields.filter((field) =>
      /^column_\d+$/.test(String(field.name ?? "")),
    ).length;
    return unnamed < 2 || unnamed / fields.length < 0.5;
  });
}

/**
 * A table can contain several sequential data blocks with their own
 * sub-header rows (e.g. a matrix with "Program Outcomes / Program
 * Indicators" rows followed by "Course Outcomes / Course Indicators"
 * rows). When a table loop exists but rows below it start a new block,
 * create an additional loop for that block so its content is not deleted.
 *
 * A block boundary is only recognizable when the loop's fields do not
 * cover every column: the uncovered columns act as label columns, and a
 * row that fills them with new labels starts the next block.
 */
function addMissedRowBlockLoops(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const loopsByTable = new Map();
  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId || !Number.isInteger(loop.source.templateRowIndex)) {
      continue;
    }
    if (!loopsByTable.has(tableBlockId)) loopsByTable.set(tableBlockId, []);
    loopsByTable.get(tableBlockId).push(loop);
  }
  if (loopsByTable.size === 0) return;

  const additions = [];
  for (const [tableBlockId, loops] of loopsByTable) {
    const table = sections.find((section) => section.blockId === tableBlockId);
    if (!table) continue;

    const rows = table.fullRows ?? table.cellPreview ?? [];
    const headerRow = rows[0];
    if (!Array.isArray(headerRow)) continue;

    const headerLabels = new Map(
      headerRow
        .map((cell, index) => [index, String(cell ?? "").trim()])
        .filter(([, text]) => text.length > 0),
    );

    const existingRowStarts = new Set(
      loops.map((loop) => loop.source.templateRowIndex),
    );

    for (const loop of loops) {
      const rowIndex = loop.source.templateRowIndex;
      const loopRow = rows[rowIndex];
      if (!Array.isArray(loopRow)) continue;

      // Value columns are the ones the loop tags; the rest are label
      // columns. If every column is a value column there is no room for a
      // sub-header row, so the table is a single block.
      const valueColumns = new Set(
        (loop.fields ?? [])
          .map((field) => field.cellIndex)
          .filter((cellIndex) => Number.isInteger(cellIndex)),
      );
      const labelColumns = [...headerLabels.keys()].filter(
        (column) => !valueColumns.has(column),
      );
      if (labelColumns.length === 0) continue;

      for (let r = rowIndex + 1; r < rows.length - 1; r += 1) {
        const row = rows[r];
        if (!Array.isArray(row)) continue;
        const rowText = row.map((cell) => String(cell ?? "")).join(" ");
        if (/care\s*week/i.test(rowText)) continue;

        const rowLabels = labelColumns
          .map((column) => String(row[column] ?? "").trim())
          .filter((text) => text.length > 0);
        if (rowLabels.length === 0) continue;

        // The row is a sub-header only if it introduces labels that differ
        // from the table header (a new block heading).
        const sameAsHeader = labelColumns.every(
          (column) =>
            String(row[column] ?? "").trim() ===
            (headerLabels.get(column) ?? ""),
        );
        if (sameAsHeader) continue;

        const hasDataInRow = labelColumns.some(
          (column) => String(row[column + 1] ?? "").trim().length > 0,
        );
        const dataRow = hasDataInRow ? row : rows[r + 1];
        if (!Array.isArray(dataRow)) break;

        const fields = [];
        for (const column of labelColumns) {
          const label = String(row[column] ?? "").trim();
          if (!label || label.length > 40) continue;
          const valueCell = String(dataRow[column + 1] ?? "").trim();
          if (!valueCell) continue;
          fields.push({
            name: uniqueFieldName(
              fields.map((f) => f.name),
              normalizeName(label),
            ),
            label,
            cellIndex: column + 1,
            locked: false,
            richText: true,
          });
        }
        if (fields.length === 0) break;

        const newRowStart = hasDataInRow ? r : r + 1;
        if (existingRowStarts.has(newRowStart)) break;

        const firstLabel = String(row[labelColumns[0]] ?? "").trim();
        additions.push({
          name: uniqueLoopName(
            result,
            normalizeName(firstLabel || `${loop.name}_2`),
          ),
          label: firstLabel,
          source: {
            tableBlockId,
            templateRowIndex: newRowStart,
            loopOver: "row",
          },
          minRows: TEMPLATE_DEFAULT_MIN_ROWS,
          maxRows: TEMPLATE_DEFAULT_MAX_ROWS,
          fields,
          reason: "Detected a second data block below the table loop row.",
        });
        break;
      }
    }
  }

  if (additions.length > 0) {
    result.loops = [...(result.loops ?? []), ...additions];
  }
}

/**
 * Label/value tables (course information forms) can have rows the LLM
 * missed. For every table that is not a loop table, detect rows shaped like
 * [label, ":", value...] and add a variable for the value cells, plus rows
 * where the label is followed by an empty value and the content sits in the
 * next row (e.g. "COURSE DESCRIPTION" with the paragraph below it).
 */
function addMissedTableVariables(result, semanticStructure) {
  const loopTables = new Set(
    (result.loops ?? [])
      .map((loop) => loop.source?.tableBlockId)
      .filter(Boolean),
  );
  const sections = semanticStructure.sections ?? [];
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
      reason: "Detected a label/value row in a table.",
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

      // Label with an empty value: content may live in the next row
      // (e.g. "COURSE DESCRIPTION" followed by a full-width paragraph).
      const nextRow = rows[rowIndex + 1];
      if (!Array.isArray(nextRow)) continue;
      const nextNonEmpty = nextRow
        .map((cell, index) => ({ text: String(cell ?? "").trim(), index }))
        .filter((cell) => cell.text.length > 0);
      if (nextNonEmpty.length === 0 || nextNonEmpty.length > 2) continue;
      const contentCell = nextNonEmpty[0];
      if (contentCell.text.length < 40) continue;
      addVariable(label, section.blockId, rowIndex + 1, contentCell.index, undefined);
    }
  }

  if (additions.length > 0) {
    result.variables = [...(result.variables ?? []), ...additions];
  }
}

const SECTION_MARKER_RE = /^(?:\d+\.|[IVXLC]+\.)\s+/;

function hasSectionMarker(text) {
  return SECTION_MARKER_RE.test(text.trim());
}

function stripSectionMarker(text) {
  return text.trim().replace(SECTION_MARKER_RE, "");
}

function isMajorSectionHeading(text) {
  if (!text) return false;
  const clean = text.trim();
  return (
    hasSectionMarker(clean) ||
    (looksLikeHeading(clean) && textIsAllUppercase(clean))
  );
}

/**
 * Sections like "Suggested Additional References" often contain several
 * short sub-lists (books, standards, databases, tools) that vary freely per
 * course. Collapsing them into one rich-text variable lets users author the
 * whole section with the editor's rich text/markdown support instead of
 * rigid per-list loops. Adjacent list loops separated only by short heading
 * paragraphs are merged into a single range variable.
 */
function collapseAdjacentListLoops(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const sectionOrder = sections.map((section) => section.blockId);

  const listLoops = (result.loops ?? [])
    .map((loop, index) => ({
      loop,
      index,
      startIdx: sectionOrder.indexOf(loop.source?.startBlockId),
      endIdx: sectionOrder.indexOf(loop.source?.endBlockId),
    }))
    .filter(
      (entry) =>
        entry.loop.source?.loopOver === "list" &&
        entry.startIdx !== -1 &&
        entry.endIdx !== -1 &&
        entry.endIdx >= entry.startIdx,
    )
    .sort((a, b) => a.startIdx - b.startIdx);

  if (listLoops.length < 2) return;

  const groups = [];
  let current = [listLoops[0]];
  for (let i = 1; i < listLoops.length; i += 1) {
    const prev = current[current.length - 1];
    const next = listLoops[i];
    const gapBlocks = sections.slice(prev.endIdx + 1, next.startIdx);
    const hasHeaderInGap = gapBlocks.some((section) => {
      const text = (section.fullText ?? section.text ?? "").trim();
      return isMajorSectionHeading(text);
    });
    const cleanGap =
      !hasHeaderInGap &&
      gapBlocks.length <= 8 &&
      gapBlocks.every(
        (section) =>
          section.type === "paragraph" &&
          (section.fullText ?? section.text ?? "").trim().length <= 80,
      );
    if (cleanGap) {
      current.push(next);
      continue;
    }
    groups.push(current);
    current = [next];
  }
  groups.push(current);

  const mergedGroups = groups.filter((group) => group.length >= 2);
  if (mergedGroups.length === 0) return;

  const usedNames = new Set((result.variables ?? []).map((v) => v.name));
  const collapsedVariables = [];

  for (const group of mergedGroups) {
    const first = group[0];
    const last = group[group.length - 1];

    // Extend the range start backward over consecutive short sub-headings
    // (e.g. "Books") so the whole section content is replaced by one tag.
    let rangeStart = first.startIdx;
    while (rangeStart > 0) {
      const prev = sections[rangeStart - 1];
      const text = (prev.fullText ?? prev.text ?? "").trim();
      if (prev.type !== "paragraph" || !text || text.length > 40) break;
      if (isMajorSectionHeading(text)) break;
      if (looksLikeHeading(text)) {
        rangeStart -= 1;
        continue;
      }
      break;
    }

    const heading = findSectionHeading(sections, rangeStart);
    const cleanHeading = heading ? stripSectionMarker(heading).trim() : "";
    const baseName = cleanHeading
      ? normalizeName(cleanHeading) || "section_content"
      : "section_content";
    let name = baseName;
    let suffix = 2;
    while (usedNames.has(name)) {
      name = `${baseName}_${suffix}`;
      suffix += 1;
    }
    usedNames.add(name);

    collapsedVariables.push({
      name,
      label: cleanHeading || "Section Content",
      locked: false,
      richText: true,
      source: {
        startBlockId: sections[rangeStart].blockId,
        endBlockId: sections[last.endIdx].blockId,
      },
      reason: "Collapsed adjacent lists into one rich-text section field.",
    });

    const removed = new Set(group.map((entry) => entry.loop));
    result.loops = (result.loops ?? []).filter((loop) => !removed.has(loop));
  }

  if (collapsedVariables.length > 0) {
    result.variables = [...(result.variables ?? []), ...collapsedVariables];
  }
}

function textIsAllUppercase(text) {
  const letters = text.replace(/[^a-zA-Z]/g, "");
  const uppercase = text.replace(/[^A-Z]/g, "");
  return letters.length >= 3 && uppercase.length / letters.length > 0.7;
}

function findSectionHeading(sections, fromIndex) {
  const currentText = String(
    sections[fromIndex]?.fullText ?? sections[fromIndex]?.text ?? "",
  ).trim();
  if (
    currentText &&
    (hasSectionMarker(currentText) ||
      (looksLikeHeading(currentText) && textIsAllUppercase(currentText)))
  ) {
    return currentText;
  }

  for (
    let index = fromIndex - 1;
    index >= Math.max(0, fromIndex - 40);
    index -= 1
  ) {
    const text = String(
      sections[index]?.fullText ?? sections[index]?.text ?? "",
    ).trim();
    if (!text || /\{[#/]?[\w]+\}/.test(text)) continue;
    if (hasSectionMarker(text)) return text;
    if (looksLikeHeading(text) && textIsAllUppercase(text)) return text;
  }
  return currentText || "";
}

/**
 * Sections like "Course Assessment Measures" hold highly dynamic content
 * (rubric tables whose number and layout vary per course) that cannot be
 * modeled as fixed loops. Consecutive content tables under one section
 * heading collapse into a single rich-text variable so users author the
 * whole section (including tables) in the rich text editor.
 *
 * Only tables that look like dynamic content qualify: at least four rows,
 * at least one long cell, and no label/colon/value form structure (which
 * keeps course information tables static).
 */
function collapseTableSections(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const loopTables = new Set(
    (result.loops ?? [])
      .map((loop) => loop.source?.tableBlockId)
      .filter(Boolean),
  );

  const isContentTable = (section) => {
    if (section.type !== "table") {
      return false;
    }
    const secIndex = sections.findIndex((s) => s.blockId === section.blockId);
    const heading = findSectionHeading(sections, secIndex);
    const isAssessmentMeasures = /assessment\s+measures|rubrics?|peer\s+evaluat/i.test(heading);

    if (isAssessmentMeasures) {
      return true;
    }

    if (loopTables.has(section.blockId)) {
      return false;
    }

    const rows = section.fullRows ?? section.cellPreview ?? [];
    if (rows.length < 4) return false;

    let longCells = 0;
    for (const row of rows) {
      for (const cell of row ?? []) {
        const text = String(cell ?? "").trim();
        if (text.length >= 40) longCells += 1;
        // Label/value form tables (course information) have dedicated
        // ":" cells; a colon inside a content cell ("Manuscript: Chapter 4")
        // is not a form marker.
        if (text === ":") {
          return false;
        }
      }
    }
    return longCells > 0;
  };

  const entries = sections
    .map((section, index) => ({ section, index }))
    .filter(({ section }) => isContentTable(section));
  if (entries.length === 0) return;

  // Group consecutive content tables separated only by short paragraphs.
  const groups = [];
  let current = [entries[0]];
  for (let i = 1; i < entries.length; i += 1) {
    const prev = current[current.length - 1];
    const next = entries[i];
    const gapBlocks = sections.slice(prev.index + 1, next.index);
    const hasMajorHeaderInGap = gapBlocks.some((section) => {
      const text = (section.fullText ?? section.text ?? "").trim();
      return isMajorSectionHeading(text);
    });
    const cleanGap =
      !hasMajorHeaderInGap &&
      gapBlocks.length <= 8 &&
      gapBlocks.every(
        (section) =>
          section.type === "paragraph" &&
          (section.fullText ?? section.text ?? "").trim().length <= 80,
      );
    if (cleanGap) {
      current.push(next);
      continue;
    }
    groups.push(current);
    current = [next];
  }
  groups.push(current);

  const usedNames = new Set((result.variables ?? []).map((v) => v.name));
  const collapsed = [];

  for (const group of groups) {
    const first = group[0];
    const last = group[group.length - 1];
    const heading = findSectionHeading(sections, first.index);
    const cleanHeading = heading ? stripSectionMarker(heading).trim() : "";
    const baseName = cleanHeading
      ? normalizeName(cleanHeading) || "section_content"
      : "section_content";
    let name = baseName;
    let suffix = 2;
    while (usedNames.has(name)) {
      name = `${baseName}_${suffix}`;
      suffix += 1;
    }
    usedNames.add(name);

    collapsed.push({
      name,
      label: cleanHeading || "Section Content",
      locked: false,
      richText: true,
      source: {
        startBlockId: first.section.blockId,
        endBlockId: last.section.blockId,
      },
      reason: "Collapsed dynamic content tables into one rich-text section field.",
    });
  }

  if (collapsed.length > 0) {
    result.variables = [...(result.variables ?? []), ...collapsed];
  }
}

function expandContentRangeVariables(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const sectionOrder = sections.map((s) => s.blockId);

  for (const v of result.variables ?? []) {
    if (!v.source?.startBlockId || !v.source?.endBlockId) continue;
    const startIdx = sectionOrder.indexOf(v.source.startBlockId);
    let endIdx = sectionOrder.indexOf(v.source.endBlockId);
    if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) continue;

    for (let i = endIdx + 1; i < sections.length; i++) {
      const section = sections[i];
      if (section.type === "table") break;

      const text = (section.fullText ?? section.text ?? "").trim();
      if (isMajorSectionHeading(text)) break;

      const isOtherStart =
        (result.variables ?? []).some(
          (other) =>
            other !== v &&
            (other.source?.blockId === section.blockId ||
              other.source?.startBlockId === section.blockId),
        ) ||
        (result.loops ?? []).some(
          (loop) =>
            loop.source?.tableBlockId === section.blockId ||
            loop.source?.startBlockId === section.blockId,
        );
      if (isOtherStart) break;

      endIdx = i;
    }

    v.source.endBlockId = sectionOrder[endIdx];
  }
}

function pruneLoopsInsideRangeVariables(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const sectionOrder = sections.map((s) => s.blockId);

  const rangeVars = (result.variables ?? []).filter(
    (v) => v.source?.startBlockId && v.source?.endBlockId,
  );
  if (rangeVars.length === 0 || !(result.loops ?? []).length) return;

  const ranges = rangeVars
    .map((v) => {
      const startIdx = sectionOrder.indexOf(v.source.startBlockId);
      const endIdx = sectionOrder.indexOf(v.source.endBlockId);
      return { startIdx, endIdx };
    })
    .filter((r) => r.startIdx !== -1 && r.endIdx !== -1 && r.endIdx >= r.startIdx);

  if (ranges.length === 0) return;

  result.loops = (result.loops ?? []).filter((loop) => {
    const blockId = loop.source?.tableBlockId || loop.source?.startBlockId;
    if (!blockId) return true;
    const blockIdx = sectionOrder.indexOf(blockId);
    if (blockIdx === -1) return true;

    return !ranges.some((r) => blockIdx >= r.startIdx && blockIdx <= r.endIdx);
  });
}

function pruneFrontMatterLoops(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const firstSubstantiveTable = sections.find(
    (s) => s.type === "table" && (s.rows >= 3 || s.cols >= 3),
  );
  if (!firstSubstantiveTable) return;

  const tablePos = firstSubstantiveTable.position ?? 0;
  result.loops = (result.loops ?? []).filter((loop) => {
    if (loop.source?.loopOver === "list" || loop.source?.startBlockId) {
      const startBlockId = loop.source?.startBlockId;
      const section = sections.find((s) => s.blockId === startBlockId);
      if (section && (section.position ?? 0) < tablePos) {
        return false;
      }
    }
    return true;
  });
}

function splitTableSubSections(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const existingLoops = result.loops ?? [];
  const newLoops = [];

  for (const loop of existingLoops) {
    newLoops.push(loop);
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) continue;
    const table = sections.find((s) => s.blockId === tableBlockId);
    if (!Array.isArray(table?.fullRows)) continue;

    const startIndex = Number.isInteger(loop.source?.templateRowIndex)
      ? loop.source.templateRowIndex
      : 0;

    for (let i = startIndex + 1; i < table.fullRows.length; i++) {
      const row = table.fullRows[i];
      const firstCell = (row[0] || "").trim();
      const thirdCell = (row[2] || "").trim();
      const prevRow = table.fullRows[i - 1];
      const prevFirstCell = (prevRow[0] || "").trim();

      if (firstCell.length > 2 && prevFirstCell === "" && !firstCell.includes(":")) {
        const alreadyHasLoop = existingLoops.some(
          (l) => l.source?.tableBlockId === tableBlockId && l.source?.templateRowIndex === i,
        );
        if (!alreadyHasLoop) {
          const subLoopName = normalizeName(firstCell);
          const fields = [];
          if (row.length > 1) {
            fields.push({
              name: subLoopName,
              label: firstCell,
              cellIndex: 1,
              locked: false,
              richText: true,
            });
          }
          if (thirdCell && row.length > 3) {
            const thirdName = normalizeName(thirdCell);
            fields.push({
              name: thirdName,
              label: thirdCell,
              cellIndex: 3,
              locked: false,
              richText: true,
            });
          }
          newLoops.push({
            name: subLoopName,
            label: firstCell + (thirdCell ? " & " + thirdCell : ""),
            source: {
              tableBlockId,
              templateRowIndex: i,
              loopOver: "row",
            },
            fields,
            minRows: 1,
            maxRows: 40,
          });
        }
      }
    }
  }
  result.loops = newLoops;
}

function renameFieldsFromSubHeaders(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) continue;
    if (!Number.isInteger(loop.source.templateRowIndex)) continue;

    const table = sections.find((s) => s.blockId === tableBlockId);
    if (!table) continue;

    const rows = table.fullRows ?? table.cellPreview ?? [];
    const headerRow = rows[0];
    if (!Array.isArray(headerRow)) continue;

    const dataRowIdx = loop.source.templateRowIndex;
    if (dataRowIdx < 2) continue;

    const subHeaderRow = rows[dataRowIdx - 1];
    if (!Array.isArray(subHeaderRow)) continue;

    const subHeaderNonEmpty = subHeaderRow.filter(
      (c) => (c || "").trim().length > 0,
    );
    const maxSubLen = Math.max(
      0,
      ...subHeaderNonEmpty.map((c) => c.trim().length),
    );
    if (maxSubLen >= 20) continue;

    const parentPrefix = normalizeName(
      (loop.name || "").split("_").slice(0, 2).join("_"),
    );

    for (const field of loop.fields ?? []) {
      if (
        !field.name ||
        !Number.isInteger(field.cellIndex) ||
        field.cellIndex < 0
      )
        continue;

      const subCell = (subHeaderRow[field.cellIndex] || "").trim();
      if (!subCell || subCell.length < 2 || subCell.length > 30) continue;

      const subName = normalizeName(subCell);
      const subLower = subCell.toLowerCase().replace(/[^a-z0-9]/g, "");
      const nameLower = field.name.toLowerCase().replace(/_/g, "");
      if (nameLower.includes(subLower)) continue;

      const combined = parentPrefix
        ? normalizeName(parentPrefix + "_" + subName)
        : subName;
      const oldName = field.name;
      field.name = uniqueFieldName(
        loop.fields.filter((f) => f !== field).map((f) => f.name),
        combined,
      );
      if (field.label === oldName || !field.label) {
        field.label = subCell;
      }
    }
  }
}

function pruneUnavailableTableFields(result, semanticStructure) {
  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) continue;

    const table = (semanticStructure.sections ?? []).find(
      (section) => section.blockId === tableBlockId,
    );
    const rowIndex = Number.isInteger(loop.source.templateRowIndex)
      ? loop.source.templateRowIndex
      : 1;
    const row = table?.fullRows?.[rowIndex] ?? table?.cellPreview?.[rowIndex];
    if (!Array.isArray(row)) continue;

    loop.fields = (loop.fields ?? []).filter(
      (field) =>
        !Number.isInteger(field.cellIndex) ||
        (field.cellIndex >= 0 && field.cellIndex < row.length),
    );
  }

  result.loops = (result.loops ?? []).filter(
    (loop) => (loop.fields ?? []).length > 0,
  );
}

function addRowConditionControlFields(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId || !Number.isInteger(loop.source.templateRowIndex)) {
      continue;
    }

    const table = sections.find(
      (section) => section.blockId === tableBlockId,
    );
    if (!table) continue;

    const rows = table.fullRows ?? table.cellPreview ?? [];

    for (const rule of ROW_CONDITION_RULES) {
      if (loop.fields?.some((field) => field.name === rule.field)) continue;

      const hasMatch = rows.some((row) =>
        (Array.isArray(row) ? row : []).some(
          (cell) =>
            typeof cell === "string" && rule.pattern.test(cell),
        ),
      );

      if (hasMatch) {
        loop.fields.push({
          name: rule.field,
          label: toLabel(rule.field),
          locked: true,
        });
      }
    }
  }
}

function toLabel(name) {
  return String(name ?? "")
    .replace(/^show_/, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function groupContainsOnlyTemplateTags(group) {
  return (group.items ?? []).every((item) =>
    /\{[#/]?[\w]+\}/.test(String(item.text ?? "")),
  );
}

function groupLooksLikeLabelValueFields(group) {
  const items = group.items ?? [];
  if (items.length < 2) return false;

  const labelValueCount = items.filter((item) => {
    const text = String(item.text ?? "")
      .replace(/https?:\/\/\S+/gi, "")
      .trim();
    const [label, value] = text.split(/[:：]/, 2);
    return label && value !== undefined && value.trim().length > 0 && label.length <= 60;
  }).length;

  return labelValueCount / items.length > 0.55;
}

function nearbyListLabel(sections, group) {
  const startIndex = sections.findIndex(
    (section) => section.blockId === group.startBlockId,
  );
  if (startIndex === -1) return group.items?.[0]?.text ?? group.id;

  for (let idx = startIndex - 1; idx >= Math.max(0, startIndex - 3); idx--) {
    const text = String(
      sections[idx]?.fullText ?? sections[idx]?.text ?? "",
    ).trim();
    if (!text || /\{[#/]?[\w]+\}/.test(text)) continue;
    if (looksLikeHeading(text) || hasSectionMarker(text)) {
      return text.replace(/:$/, "").trim();
    }
  }

  const heading = findSectionHeading(sections, startIndex);
  if (heading) return heading.replace(/:$/, "").trim();

  return group.items?.[0]?.text ?? group.id;
}

function nearbyTableLabel(sections, table) {
  const tableIndex = sections.findIndex(
    (section) => section.blockId === table.blockId,
  );
  if (tableIndex === -1) return table.headerTexts?.join(" ");

  for (
    let index = tableIndex - 1;
    index >= Math.max(0, tableIndex - 12);
    index--
  ) {
    const text = String(sections[index]?.fullText ?? sections[index]?.text ?? "")
      .replace(/:$/, "")
      .trim();
    if (looksLikeHeading(text)) return text;
  }

  return table.headerTexts?.join(" ");
}

function looksLikeHeading(text) {
  if (text.length > 80 || /[.!?]$/.test(text)) return false;
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (!letters) return false;
  const uppercase = text.replace(/[^A-Z]/g, "").length;
  return uppercase / letters.length > 0.55 || /^[A-Z][\w\s/&-]+$/.test(text);
}

function propagateVariableSources(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const paragraphs = sections.filter((s) => s.type === "paragraph");
  const existingBlockIds = new Set(
    (result.variables ?? []).map((v) => v.source?.blockId).filter(Boolean),
  );

  const additions = [];

  for (const variable of result.variables ?? []) {
    if (variable.locked) continue;
    if (!variable.source?.blockId) continue;

    const value = extractVariableValue(variable, sections);
    if (!value || value.length < 4) continue;

    const normalizedValue = value.toLowerCase().trim();

    for (const para of paragraphs) {
      if (para.blockId === variable.source.blockId) continue;
      if (existingBlockIds.has(para.blockId)) continue;

      const paraText = (para.fullText ?? para.text ?? "").trim();
      const paraStripped = extractValueAfterLabel(paraText).toLowerCase();
      if (paraText.toLowerCase() === normalizedValue || paraStripped === normalizedValue) {
        existingBlockIds.add(para.blockId);
        additions.push({
          ...variable,
          source: {
            blockId: para.blockId,
          },
        });
      }
    }
  }

  if (additions.length > 0) {
    result.variables = [...(result.variables ?? []), ...additions];
  }
}

function extractVariableValue(variable, sections) {
  const section = sections.find((s) => s.blockId === variable.source?.blockId);
  if (!section) return null;

  if (section.type === "paragraph") {
    const text = section.fullText ?? section.text ?? "";
    return extractValueAfterLabel(text);
  }

  if (section.type === "table") {
    const rows = section.fullRows ?? section.cellPreview ?? [];
    const row = rows[variable.source?.rowIndex];
    if (!Array.isArray(row)) return null;
    const cellText = row[variable.source?.cellIndex];
    if (typeof cellText !== "string") return null;
    return extractValueAfterLabel(cellText);
  }

  return null;
}

function extractValueAfterLabel(text) {
  const match = text.match(/[:：]\s*(.+)/);
  return match ? match[1].trim() : text.trim();
}

function attachVariableSectionTitles(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  let currentHeading = "General Fields";
  const headingByBlockId = new Map();

  for (const section of sections) {
    if (section.type === "table") {
      const firstRow = section.fullRows?.[0] || section.cellPreview?.[0] || [];
      const firstCell = (firstRow[0] || "").trim();
      const otherCells = firstRow
        .slice(1)
        .filter((c) => (c || "").trim().length > 0);

      if (
        firstCell.length >= 3 &&
        firstCell.length <= 60 &&
        otherCells.length === 0 &&
        !firstCell.includes(":")
      ) {
        const clean = firstCell
          .replace(/^[0-9IVXLCDM]+[.)]\s*/i, "")
          .trim()
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase());
        if (clean.length > 2) {
          headingByBlockId.set(section.blockId, clean);
          continue;
        }
      }
    }

    if (section.type === "paragraph") {
      const text = (section.fullText ?? section.text ?? "").trim();
      const headingMatch = text.match(
        /^(?:[0-9IVXLCDM]+[.)]|Section\s+[A-Z0-9]+[:.]?)\s+(.+)/i,
      );
      if (headingMatch && headingMatch[1] && headingMatch[1].length <= 60) {
        const clean = headingMatch[1]
          .trim()
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase());
        if (clean.length > 2) {
          currentHeading = clean;
        }
      }
    }

    headingByBlockId.set(section.blockId, currentHeading);
  }

  for (const variable of result.variables ?? []) {
    if (!variable.source) {
      variable.source = {};
    }
    const blockId =
      variable.source.blockId ||
      variable.source.startBlockId ||
      variable.source.tableBlockId;
    const detectedHeading =
      variable.source.sectionTitle ||
      (blockId ? headingByBlockId.get(blockId) : null);
    variable.source.sectionTitle = detectedHeading || "General Fields";
  }
}

module.exports = {
  enrichClassification,
};
