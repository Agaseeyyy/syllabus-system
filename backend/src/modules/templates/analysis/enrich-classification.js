const { hydrateLoopDefaults } = require("./loop-defaults");
const { addSignatureVariables } = require("./signature-detector");
const {
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_DEFAULT_MIN_ROWS,
} = require("../../../constants/template");
const {
  normalizeName,
  singularizeLabel,
  singularizeName,
  uniqueFieldName,
  uniqueLoopName,
} = require("./naming");

function enrichClassification(result, semanticStructure) {
  pruneDuplicateLoopVariables(result);
  addMissedTableLoops(result, semanticStructure);
  addMissedListLoops(result, semanticStructure);
  addSignatureVariables(result, semanticStructure);
  pruneUnavailableTableFields(result, semanticStructure);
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

module.exports = {
  enrichClassification,
};
