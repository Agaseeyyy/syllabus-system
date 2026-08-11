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
const { isTableInstructionLoop } = require("../structure/rendering");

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
  renameFieldsFromSubHeaders(result, semanticStructure);
  pruneUnavailableTableFields(result, semanticStructure);
  pruneGridSpanConflicts(result, semanticStructure);
  addRowConditionControlFields(result, semanticStructure);
  propagateVariableSources(result, semanticStructure);
  hydrateLoopDefaults(result, semanticStructure);
  return result;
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
  const byTableBlock = new Map();
  const kept = [];
  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) {
      kept.push(loop);
      continue;
    }
    const existing = byTableBlock.get(tableBlockId);
    if (!existing) {
      byTableBlock.set(tableBlockId, loop);
      kept.push(loop);
    } else {
      const moreFields =
        (loop.fields?.length ?? 0) > (existing.fields?.length ?? 0);
      if (moreFields) {
        kept.splice(kept.indexOf(existing), 1, loop);
        byTableBlock.set(tableBlockId, loop);
      }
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
  const covered = new Set(
    (result.loops ?? [])
      .map((loop) => loop.source)
      .filter(Boolean)
      .flatMap((source) => [
        source.startBlockId,
        source.endBlockId,
        source.tableBlockId,
      ])
      .filter(Boolean),
  );

  const sections = semanticStructure.sections ?? [];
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
      source.endBlockId = target.endBlockId;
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

function pickContainedListGroup(groups, sectionOrder, startIdx, endIdx, startBlockId) {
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
      const endNumId = sections[prev.endIdx]?.list?.numId;
      const startNumId = sections[next.startIdx]?.list?.numId;
      if (endNumId && startNumId && endNumId === startNumId) {
        currentGroup.push(next);
        continue;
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

function correctTemplateRowIndices(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  for (const loop of result.loops ?? []) {
    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) continue;
    if (!Number.isInteger(loop.source.templateRowIndex)) continue;

    const table = sections.find((s) => s.blockId === tableBlockId);
    if (!table) continue;

    const rows = table.fullRows ?? table.cellPreview ?? [];
    const headerTexts = table.headerTexts ?? [];
    let idx = loop.source.templateRowIndex;

    while (idx < rows.length - 1) {
      const row = rows[idx];
      if (!Array.isArray(row)) break;

      const nonEmpty = row.filter((c) => (c || "").trim().length > 0);
      const maxLen = Math.max(0, ...nonEmpty.map((c) => c.trim().length));

      const isTitle = nonEmpty.length <= 1 && maxLen > 30;
      if (isTitle) { idx++; continue; }

      const isHeader = headerTexts.length > 0 && headerTexts.every((h, i) => {
        const cell = (row[i] || "").trim().toLowerCase().replace(/\s+/g, " ");
        return h && cell && cell === h.trim().toLowerCase().replace(/\s+/g, " ");
      });
      if (isHeader) { idx++; continue; }

      const isSubHeader = nonEmpty.length > 0 && maxLen < 15 &&
        (() => {
          const nextRow = rows[idx + 1];
          if (!Array.isArray(nextRow)) return false;
          const nextNonEmpty = nextRow.filter((c) => (c || "").trim().length > 0);
          const nextMaxLen = Math.max(0, ...nextNonEmpty.map((c) => c.trim().length));
          return nextMaxLen > maxLen * 2;
        })();
      if (isSubHeader) { idx++; continue; }

      const tooEmpty = nonEmpty.length <= 1 && row.length > 3;
      if (tooEmpty) { idx++; continue; }

      break;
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
      if (!subCell || subCell.length < 2) continue;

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
    if (!isTableInstructionLoop(loop)) continue;

    const tableBlockId = loop.source?.tableBlockId;
    if (!tableBlockId) continue;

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
    const text = String(item.text ?? "");
    const [label, value] = text.split(/[:：]/, 2);
    return label && value !== undefined && label.length <= 60;
  }).length;

  return labelValueCount / items.length > 0.55;
}

function nearbyListLabel(sections, group) {
  const startIndex = sections.findIndex(
    (section) => section.blockId === group.startBlockId,
  );
  if (startIndex === -1) return group.items?.[0]?.text ?? group.id;

  for (
    let index = startIndex - 1;
    index >= Math.max(0, startIndex - 25);
    index--
  ) {
    const text = String(sections[index]?.fullText ?? sections[index]?.text ?? "")
      .replace(/:$/, "")
      .trim();
    if (!text || /\{[#/]?[\w]+\}/.test(text)) continue;
    if (looksLikeHeading(text)) return text;
  }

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

module.exports = {
  enrichClassification,
};
