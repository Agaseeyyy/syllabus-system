const { cleanupLockedText } = require("./naming");

function hydrateLoopDefaults(result, semanticStructure) {
  const lockedByName = new Map(
    (result.lockedFields ?? []).map((field) => [field.name, field]),
  );

  for (const loop of result.loops ?? []) {
    const rows = defaultRowsForLoop(loop, semanticStructure);
    if (rows.length === 0) continue;

    const fieldNames = new Set((loop.fields ?? []).map((field) => field.name));
    const hasAnyValue = rows.some((row) => rowHasAnyValue(row, fieldNames));
    if (!hasAnyValue) continue;

    lockedByName.set(loop.name, {
      name: loop.name,
      value: rows,
    });
  }

  result.lockedFields = Array.from(lockedByName.values());
}

function rowHasAnyValue(row, fieldNames) {
  for (const [key, value] of Object.entries(row ?? {})) {
    if (fieldNames.has(key) && String(value ?? "").trim()) {
      return true;
    }

    if (
      Array.isArray(value) &&
      value.some((item) => rowHasAnyValue(item, fieldNames))
    ) {
      return true;
    }
  }

  return false;
}

function defaultRowsForLoop(loop, semanticStructure) {
  if (loop.source?.tableBlockId) {
    return defaultRowsForTableLoop(loop, semanticStructure);
  }

  if (loop.source?.startBlockId && loop.source?.endBlockId) {
    return defaultRowsForListLoop(loop, semanticStructure);
  }

  return [];
}

function defaultRowsForTableLoop(loop, semanticStructure) {
  const table = (semanticStructure.sections ?? []).find(
    (section) => section.blockId === loop.source.tableBlockId,
  );
  if (!Array.isArray(table?.fullRows)) return [];

  const startIndex = Number.isInteger(loop.source.templateRowIndex)
    ? loop.source.templateRowIndex
    : 1;

  return table.fullRows
    .slice(startIndex)
    .map((row) => {
      const next = {};
      for (const field of loop.fields ?? []) {
        if (!field?.name || !Number.isInteger(field.cellIndex)) continue;
        const value = cleanupLockedText(row[field.cellIndex]);
        if (value) next[field.name] = value;
      }
      return next;
    })
    .filter((row) => Object.keys(row).length > 0);
}

function defaultRowsForListLoop(loop, semanticStructure) {
  const fieldName = (loop.fields ?? []).find((field) => field?.name)?.name;
  if (!fieldName) return [];

  const sections = semanticStructure.sections ?? [];
  const startIndex = sections.findIndex(
    (section) => section.blockId === loop.source.startBlockId,
  );
  const endIndex = sections.findIndex(
    (section) => section.blockId === loop.source.endBlockId,
  );
  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) return [];

  const nestedRows = buildNestedListRows(
    sections.slice(startIndex, endIndex + 1),
    fieldName,
  );
  if (nestedRows.length > 0) {
    return nestedRows;
  }

  const group = (semanticStructure.listGroups ?? []).find(
    (item) =>
      item.startBlockId === loop.source.startBlockId &&
      item.endBlockId === loop.source.endBlockId,
  );

  if (group?.items?.length) {
    return group.items
      .map((item) => ({
        [fieldName]: cleanupLockedText(item.fullText ?? item.text),
      }))
      .filter((row) => row[fieldName]);
  }

  return sections
    .slice(startIndex, endIndex + 1)
    .map((section) => ({
      [fieldName]: cleanupLockedText(section.fullText ?? section.text),
    }))
    .filter((row) => row[fieldName]);
}

function buildNestedListRows(sections, fieldName) {
  const listSections = sections.filter(
    (section) => section.type === "paragraph",
  );

  if (listSections.length === 0) return [];

  const roots = [];
  const stack = [];

  for (const section of listSections) {
    const text = cleanupLockedText(section.fullText ?? section.text);
    if (!text) continue;

    const level = getListItemLevel(section);
    if (level === null) continue;
    const item = { [fieldName]: text };

    while (stack.length > 0 && level <= stack[stack.length - 1].level) {
      stack.pop();
    }

    if (stack.length === 0) {
      roots.push(item);
    } else {
      const parent = stack[stack.length - 1].item;
      parent.children = Array.isArray(parent.children) ? parent.children : [];
      parent.children.push(item);
    }

    stack.push({ level, item });
  }

  return roots;
}

function getListItemLevel(section) {
  if (Number.isInteger(section.list?.level)) {
    return section.list.level;
  }

  const text = cleanupLockedText(section.fullText ?? section.text);
  if (!text) return null;

  const match = text.match(/^\s*(\d+(?:\.\d+)+)(?:[.)])?(?:\s+|$)/);
  if (!match) return null;

  return match[1].split(".").length - 1;
}

module.exports = {
  hydrateLoopDefaults,
};
