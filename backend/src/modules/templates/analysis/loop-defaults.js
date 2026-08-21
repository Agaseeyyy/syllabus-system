const { cleanupLockedText } = require("./naming");

function hydrateLoopDefaults(result, semanticStructure) {
  const lockedByName = new Map(
    (result.lockedFields ?? []).map((field) => [field.name, field]),
  );

  for (const loop of result.loops ?? []) {
    const rows = defaultRowsForLoop(loop, semanticStructure, result.loops);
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

function defaultRowsForLoop(loop, semanticStructure, allLoops = []) {
  if (loop.source?.tableBlockId) {
    return defaultRowsForTableLoop(loop, semanticStructure, allLoops);
  }

  if (loop.source?.startBlockId && loop.source?.endBlockId) {
    return defaultRowsForListLoop(loop, semanticStructure);
  }

  return [];
}

function defaultRowsForTableLoop(loop, semanticStructure, allLoops = []) {
  const table = (semanticStructure.sections ?? []).find(
    (section) => section.blockId === loop.source.tableBlockId,
  );
  if (!Array.isArray(table?.fullRows)) return [];

  const startIndex = Number.isInteger(loop.source.templateRowIndex)
    ? loop.source.templateRowIndex
    : 0;

  const loopsPool = allLoops.length > 0 ? allLoops : (semanticStructure.loops ?? []);
  const allLoopsOnTable = loopsPool.filter(
    (l) => l.source?.tableBlockId === loop.source.tableBlockId && Number.isInteger(l.source?.templateRowIndex),
  );
  const nextLoopStarts = allLoopsOnTable
    .map((l) => l.source.templateRowIndex)
    .filter((idx) => idx > startIndex)
    .sort((a, b) => a - b);
  const detectedSubHeaderIndices = [];
  for (let i = startIndex + 1; i < table.fullRows.length; i++) {
    const row = table.fullRows[i];
    const firstCell = (row[0] || "").trim();
    const prevRow = table.fullRows[i - 1];
    const prevFirstCell = (prevRow[0] || "").trim();
    if (firstCell.length > 2 && prevFirstCell === "" && !firstCell.includes(":")) {
      detectedSubHeaderIndices.push(i);
    }
  }

  const boundaryCandidates = [
    ...nextLoopStarts,
    ...detectedSubHeaderIndices.filter((idx) => idx > startIndex),
  ].sort((a, b) => a - b);

  const endIndex =
    boundaryCandidates.length > 0 ? boundaryCandidates[0] : table.fullRows.length;

  return table.fullRows
    .slice(startIndex, endIndex)
    .map((row) => {
      const next = {};
      for (let fi = 0; fi < (loop.fields ?? []).length; fi++) {
        const field = loop.fields[fi];
        if (!field?.name || !Number.isInteger(field.cellIndex)) continue;
        const value = defaultCellValue(table, row, field.cellIndex);
        if (value) next[field.name] = value;
        if (isHtml(value)) loop.fields[fi] = { ...field, richText: true };
      }
      return next;
    })
    .filter((row) => Object.keys(row).length > 0);
}

function defaultRowsForListLoop(loop, semanticStructure) {
  const fieldIndex = (loop.fields ?? []).findIndex((field) => field?.name);
  if (fieldIndex === -1) return [];
  const fieldName = loop.fields[fieldIndex].name;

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
    if (nestedRows.some((row) => rowContainsHtml(row, fieldName))) {
      loop.fields[fieldIndex] = { ...loop.fields[fieldIndex], richText: true };
    }
    return nestedRows;
  }

  const group = (semanticStructure.listGroups ?? []).find(
    (item) =>
      item.startBlockId === loop.source.startBlockId &&
      item.endBlockId === loop.source.endBlockId,
  );

  if (group?.items?.length) {
    const rows = group.items
      .map((item) => ({
        [fieldName]: defaultListSectionValue(item),
      }))
      .filter((row) => row[fieldName]);
    if (rows.some((row) => isHtml(row[fieldName]))) {
      loop.fields[fieldIndex] = { ...loop.fields[fieldIndex], richText: true };
    }
    return rows;
  }

  const rows = sections
    .slice(startIndex, endIndex + 1)
    .map((section) => ({
      [fieldName]: defaultListSectionValue(section),
    }))
    .filter((row) => row[fieldName]);
  if (rows.some((row) => isHtml(row[fieldName]))) {
    loop.fields[fieldIndex] = { ...loop.fields[fieldIndex], richText: true };
  }
  return rows;
}

function buildNestedListRows(sections, fieldName) {
  const listSections = sections.filter(
    (section) => section.type === "paragraph",
  );

  if (listSections.length === 0) return [];

  const roots = [];
  const stack = [];

  for (const section of listSections) {
    const text = defaultListSectionValue(section);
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

function rowContainsHtml(row, fieldName) {
  if (!row || typeof row !== "object") return false;
  if (isHtml(row[fieldName])) return true;
  return Array.isArray(row.children)
    ? row.children.some((child) => rowContainsHtml(child, fieldName))
    : false;
}

function defaultCellValue(table, row, cellIndex) {
  const htmlValue = table.fullRowsHtml?.[table.fullRows.indexOf(row)]?.[cellIndex];
  if (isHtml(htmlValue)) return htmlValue;
  return cleanupLockedText(row[cellIndex]);
}

function defaultSectionValue(section) {
  if (isHtml(section.fullHtml)) return section.fullHtml;
  return cleanupLockedText(section.fullText ?? section.text);
}

function defaultListSectionValue(section) {
  const raw = isHtml(section.fullHtml)
    ? section.fullHtml
    : cleanupLockedText(section.fullText ?? section.text);
  return cleanListLoopValue(raw);
}

function stripLeadingListMarker(text) {
  if (typeof text !== "string") return text;
  return text
    .replace(
      /^\s*(?:(?:\d+(?:\.\d+)*|[a-zA-Z]|[ivxIVX]+)[\.\)]|\((?:\d+(?:\.\d+)*|[a-zA-Z]|[ivxIVX]+)\))\s+/,
      "",
    )
    .replace(
      /^\s*[\u2022\u2023\u25E6\u2043\u2219\u25CF\u25CB\u25A0\u25A1\-\*]\s+/,
      "",
    )
    .trim();
}

function cleanListLoopValue(raw) {
  if (typeof raw !== "string") return raw;
  let val = raw.trim();
  if (!val) return "";

  // 1. Unwrap outer <ol><li>...</li></ol> or <ul><li>...</li></ul>
  const listMatch = val.match(
    /^<(?:ol|ul)[^>]*>\s*<li[^>]*>([\s\S]*?)<\/li>\s*<\/(?:ol|ul)>$/i,
  );
  if (listMatch) {
    val = listMatch[1].trim();
  } else {
    const liMatch = val.match(/^<li[^>]*>([\s\S]*?)<\/li>$/i);
    if (liMatch) {
      val = liMatch[1].trim();
    }
  }

  // 2. If wrapped in <p>...</p>, extract inner or strip leading marker inside <p>
  const pMatch = val.match(/^<p(?:\s+[^>]*)?>([\s\S]*?)<\/p>$/i);
  if (pMatch) {
    const inner = pMatch[1];
    const strippedInner = stripLeadingListMarker(inner);
    const pTagMatch = val.match(/^<p(\s+[^>]*)?>/i);
    const pAttrs = pTagMatch && pTagMatch[1] ? pTagMatch[1] : "";
    if (/<[a-z][\s\S]*>/i.test(strippedInner) || pAttrs) {
      val = `<p${pAttrs}>${strippedInner}</p>`;
    } else {
      val = unescapeHtmlEntities(strippedInner);
    }
  } else {
    val = stripLeadingListMarker(val);
    if (!/<[a-z][\s\S]*>/i.test(val)) {
      val = unescapeHtmlEntities(val);
    }
  }

  return val;
}

function unescapeHtmlEntities(str) {
  if (typeof str !== "string") return str;
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function isHtml(value) {
  return typeof value === "string" && /<[a-z][\s\S]*>/i.test(value);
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
  cleanListLoopValue,
  stripLeadingListMarker,
};
