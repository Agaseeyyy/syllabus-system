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
  addMissedTableLoops(result, semanticStructure);
  addMissedListLoops(result, semanticStructure);
  nestChildListLoops(result, semanticStructure);
  addSignatureVariables(result, semanticStructure);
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

    const rawCount = spans.length;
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
      if (paraText.toLowerCase() === normalizedValue) {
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
