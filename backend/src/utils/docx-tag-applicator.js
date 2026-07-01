const fs = require("fs");
const path = require("path");
const PizZip = require("pizzip");
const { extractCells, extractRows, scanDocxBody } = require("./docx-semantic-extractor");

async function applyTagsToDocx(filePath, classification) {
  const content = fs.readFileSync(filePath, "binary");
  const zip = new PizZip(content);
  const documentFile = zip.files["word/document.xml"];
  if (!documentFile) {
    throw new Error("DOCX is missing word/document.xml");
  }

  let xml = documentFile.asText();
  xml = applyVariables(xml, classification.variables ?? []);
  xml = applyLoops(xml, classification.loops ?? []);
  xml = removeBlocks(xml, classification.removeBlocks ?? []);

  zip.file("word/document.xml", xml);
  return zip.generate({ type: "nodebuffer" });
}

function applyVariables(xml, variables) {
  let result = xml;
  const variablesBySource = new Map();

  for (const variable of variables) {
    const source = variable.source;
    if (variable.defaultOnly) continue;
    if (!variable.name || !source?.blockId) continue;

    const key = [
      source.blockId,
      source.rowIndex ?? "",
      source.cellIndex ?? "",
    ].join(":");
    const existing = variablesBySource.get(key);
    if (existing) {
      existing.items.push(variable);
    } else {
      variablesBySource.set(key, {
        source,
        items: [variable],
      });
    }
  }

  for (const { source, items } of variablesBySource.values()) {
    const names = items.map((item) => item.name);
    const tag = names.map((name) => `{${name}}`).join(" ");
    if (source.blockId.startsWith("p_")) {
      const clusteredItems = items.filter((item) =>
        Number.isInteger(item.source?.clusterIndex),
      );
      if (clusteredItems.length > 0) {
        result = replaceParagraphTextClusterValues(
          result,
          source.blockId,
          clusteredItems,
        );
        continue;
      }

      result =
        names.length > 1
          ? replaceParagraphTextClusters(result, source.blockId, names)
          : replaceParagraphText(result, source.blockId, tag, {
              preserveLabel: true,
            });
    } else if (source.blockId.startsWith("tbl_")) {
      const clusteredItems = items.filter((item) =>
        Number.isInteger(item.source?.clusterIndex),
      );
      if (clusteredItems.length > 0) {
        result = replaceTableCellTextClusterValues(
          result,
          source.blockId,
          source.rowIndex,
          source.cellIndex,
          clusteredItems,
        );
        continue;
      }

      result =
        names.length > 1
          ? replaceTableCellTextClusters(
              result,
              source.blockId,
              source.rowIndex,
              source.cellIndex,
              names,
            )
          : replaceTableCellText(
              result,
              source.blockId,
              source.rowIndex,
              source.cellIndex,
              tag,
              { preserveLabel: true },
            );
    }
  }

  return result;
}

function applyLoops(xml, loops) {
  let result = xml;
  const blockLoops = [];

  for (const loop of loops) {
    const tableBlockId = loop.source?.tableBlockId;
    const rowIndex = loop.source?.templateRowIndex;
    if (!loop.name) continue;
    if (loop.defaultOnly) continue;

    if (tableBlockId && Number.isInteger(rowIndex)) {
      result = replaceLoopRow(result, tableBlockId, rowIndex, loop);
      continue;
    }

    if (loop.source?.startBlockId && loop.source?.endBlockId) {
      blockLoops.push(loop);
    }
  }

  blockLoops
    .sort((a, b) => blockOrder(b.source.startBlockId) - blockOrder(a.source.startBlockId))
    .forEach((loop) => {
      result = replaceBlockLoop(result, loop);
    });

  return result;
}

function blockOrder(blockId) {
  return Number.parseInt(String(blockId ?? "").replace(/^\D+/, ""), 10) || 0;
}

function replaceParagraphText(xml, blockId, value, options = {}) {
  return replaceBlock(xml, blockId, (blockXml) =>
    replaceTextRuns(blockXml, value, options),
  );
}

function replaceParagraphTextClusters(xml, blockId, names) {
  return replaceBlock(xml, blockId, (blockXml) =>
    replaceTextClusters(blockXml, names.map((name) => `{${name}}`)),
  );
}

function replaceParagraphTextCluster(xml, blockId, clusterIndex, clusterEndIndex, value) {
  return replaceBlock(xml, blockId, (blockXml) =>
    replaceTextClusterAt(blockXml, clusterIndex, clusterEndIndex, value),
  );
}

function replaceParagraphTextClusterValues(xml, blockId, variables) {
  return replaceBlock(xml, blockId, (blockXml) =>
    replaceTextClusterValues(blockXml, variables),
  );
}

function replaceTableCellText(xml, blockId, rowIndex, cellIndex, value, options = {}) {
  if (!Number.isInteger(rowIndex) || !Number.isInteger(cellIndex)) return xml;

  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;

    const cells = extractCells(rowXml);
    const cellXml = cells[cellIndex];
    if (!cellXml) return tableXml;

    const nextCell = replaceTextRuns(cellXml, value, options);
    const nextRow = replaceNth(rowXml, cellXml, nextCell);
    return replaceNth(tableXml, rowXml, nextRow);
  });
}

function replaceTableCellTextClusters(xml, blockId, rowIndex, cellIndex, names) {
  if (!Number.isInteger(rowIndex) || !Number.isInteger(cellIndex)) return xml;

  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;

    const cells = extractCells(rowXml);
    const cellXml = cells[cellIndex];
    if (!cellXml) return tableXml;

    const nextCell = replaceTextClusters(cellXml, names.map((name) => `{${name}}`));
    const nextRow = replaceNth(rowXml, cellXml, nextCell);
    return replaceNth(tableXml, rowXml, nextRow);
  });
}

function replaceTableCellTextCluster(
  xml,
  blockId,
  rowIndex,
  cellIndex,
  clusterIndex,
  clusterEndIndex,
  value,
) {
  if (!Number.isInteger(rowIndex) || !Number.isInteger(cellIndex)) return xml;

  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;

    const cells = extractCells(rowXml);
    const cellXml = cells[cellIndex];
    if (!cellXml) return tableXml;

    const nextCell = replaceTextClusterAt(cellXml, clusterIndex, clusterEndIndex, value);
    const nextRow = replaceNth(rowXml, cellXml, nextCell);
    return replaceNth(tableXml, rowXml, nextRow);
  });
}

function replaceTableCellTextClusterValues(xml, blockId, rowIndex, cellIndex, variables) {
  if (!Number.isInteger(rowIndex) || !Number.isInteger(cellIndex)) return xml;

  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;

    const cells = extractCells(rowXml);
    const cellXml = cells[cellIndex];
    if (!cellXml) return tableXml;

    const nextCell = replaceTextClusterValues(cellXml, variables);
    const nextRow = replaceNth(rowXml, cellXml, nextCell);
    return replaceNth(tableXml, rowXml, nextRow);
  });
}

function replaceTableRows(tableXml, rows) {
  const firstRow = tableXml.indexOf("<w:tr");
  const lastRowEnd = tableXml.lastIndexOf("</w:tr>");
  if (firstRow === -1 || lastRowEnd === -1) return tableXml;

  const end = lastRowEnd + "</w:tr>".length;
  return `${tableXml.slice(0, firstRow)}${rows.join("")}${tableXml.slice(end)}`;
}

function replaceLoopRow(xml, blockId, rowIndex, loop) {
  return replaceBlock(xml, blockId, (tableXml) => {
    const rows = extractRows(tableXml);
    const rowXml = rows[rowIndex];
    if (!rowXml) return tableXml;

    const cells = extractCells(rowXml);
    if (cells.length === 0) return tableXml;

    const fieldsByCell = new Map();
    for (const field of loop.fields ?? []) {
      if (
        !field?.name ||
        !Number.isInteger(field.cellIndex) ||
        field.cellIndex < 0 ||
        field.cellIndex >= cells.length
      ) {
        continue;
      }
      fieldsByCell.set(field.cellIndex, `{${field.name}}`);
    }
    if (fieldsByCell.size === 0) return tableXml;

    let nextRow = rowXml;
    const firstFieldCell = Math.min(...fieldsByCell.keys());
    const lastFieldCell = Math.max(...fieldsByCell.keys());

    cells.forEach((cellXml, cellIndex) => {
      let value = fieldsByCell.get(cellIndex) ?? "";
      if (cellIndex === firstFieldCell) value = `{#${loop.name}}${value}`;
      if (cellIndex === lastFieldCell) value = `${value}{/${loop.name}}`;
      if (!value) return;

      nextRow = replaceNth(nextRow, cellXml, replaceTextRuns(cellXml, value));
    });

    const keptRows = rows.slice(0, rowIndex);
    keptRows.push(nextRow);
    return replaceTableRows(tableXml, keptRows);
  });
}

function replaceBlockLoop(xml, loop) {
  const blocks = scanDocxBody(xml, { includeXml: true }).sections;
  const startIndex = blocks.findIndex(
    (block) => block.blockId === loop.source.startBlockId,
  );
  const endIndex = blocks.findIndex(
    (block) => block.blockId === loop.source.endBlockId,
  );
  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) return xml;

  const range = blocks.slice(startIndex, endIndex + 1);
  if (range.some((block) => block.type !== "paragraph" || !block.xml)) return xml;

  const fieldName = firstContentFieldName(loop);
  if (!fieldName) return xml;

  const taggedValue = `{#${loop.name}}{${fieldName}}{/${loop.name}}`;
  let result = replaceNth(
    xml,
    range[0].xml,
    replaceTextRuns(range[0].xml, taggedValue),
  );

  for (const block of range.slice(1)) {
    result = replaceNth(result, block.xml, "");
  }

  return result;
}

function firstContentFieldName(loop) {
  return (loop.fields ?? []).find(
    (field) => field?.name && !String(field.name).startsWith("show_"),
  )?.name;
}

function replaceBlock(xml, blockId, replacer) {
  const blocks = scanDocxBody(xml, { includeXml: true }).sections;
  const block = blocks.find((item) => item.blockId === blockId);
  if (!block?.xml) return xml;

  return replaceNth(xml, block.xml, replacer(block.xml));
}

function replaceTextRuns(xml, value, options = {}) {
  const tag = escapeXml(value);
  const matches = [...xml.matchAll(/<w:t\b([^>]*)>([\s\S]*?)<\/w:t>/g)];
  if (matches.length > 0) {
    if (options.preserveLabel) {
      const preserved = replaceValueAfterLabel(xml, matches, tag);
      if (preserved) return preserved;
    }

    let target = matches.length - 1;
    for (let index = matches.length - 1; index >= 0; index -= 1) {
      if (String(matches[index][2] ?? "").trim().length > 0) {
        target = index;
        break;
      }
    }

    let result = xml;
    for (let index = matches.length - 1; index >= 0; index -= 1) {
      const match = matches[index];
      const start = match.index ?? -1;
      if (start < 0) continue;

      const text = index === target ? tag : "";
      const replacement = `<w:t${withPreserveSpace(match[1])}>${text}</w:t>`;
      result = `${result.slice(0, start)}${replacement}${result.slice(start + match[0].length)}`;
    }

    return result;
  }

  const run = `<w:r><w:t xml:space="preserve">${tag}</w:t></w:r>`;
  if (xml.includes("</w:p>")) {
    return xml.replace("</w:p>", `${run}</w:p>`);
  }

  return xml;
}

function replaceValueAfterLabel(xml, matches, tag) {
  const text = matches.map((match) => String(match[2] ?? "")).join("");
  const prefixEnd = labelPrefixEnd(text);
  if (prefixEnd === -1) return null;

  const segments = matches.map(() => "");
  let consumed = 0;
  let target = matches.length - 1;

  for (let index = 0; index < matches.length; index += 1) {
    const runText = String(matches[index][2] ?? "");
    const runStart = consumed;
    const runEnd = runStart + runText.length;

    if (runStart < prefixEnd) {
      segments[index] = runText.slice(0, Math.max(0, prefixEnd - runStart));
    }

    if (runStart <= prefixEnd && prefixEnd <= runEnd) {
      target = index;
    }

    consumed = runEnd;
  }

  segments[target] = `${segments[target] ?? ""}${tag}`;

  let result = xml;
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index];
    const start = match.index ?? -1;
    if (start < 0) continue;

    const replacement = `<w:t${withPreserveSpace(match[1])}>${escapeXml(segments[index])}</w:t>`;
    result = `${result.slice(0, start)}${replacement}${result.slice(start + match[0].length)}`;
  }

  return result;
}

function replaceTextClusters(xml, values) {
  const tokens = textAndTabTokens(xml);
  const clusters = [];
  let current = [];

  for (const token of tokens) {
    if (token.type === "tab") {
      if (clusterHasText(current)) {
        clusters.push(current);
        current = [];
      }
      continue;
    }

    current.push(token);
  }

  if (clusterHasText(current)) {
    clusters.push(current);
  }

  if (clusters.length < values.length) {
    return replaceTextRuns(xml, values.join(" "));
  }

  const replacements = new Map();
  for (let index = 0; index < values.length; index += 1) {
    const cluster = clusters[index].filter((token) => token.type === "text");
    const target = cluster.find((token) => token.text.trim()) ?? cluster[0];
    if (!target) continue;

    for (const token of cluster) {
      replacements.set(token.index, {
        token,
        value: token === target ? values[index] : "",
      });
    }
  }

  let result = xml;
  const ordered = [...replacements.values()].sort(
    (a, b) => b.token.start - a.token.start,
  );

  for (const { token, value } of ordered) {
    const replacement = `<w:t${withPreserveSpace(token.attrs)}>${escapeXml(value)}</w:t>`;
    result = `${result.slice(0, token.start)}${replacement}${result.slice(token.end)}`;
  }

  return result;
}

function replaceTextClusterAt(xml, clusterIndex, clusterEndIndex, value) {
  const tokens = textAndTabTokens(xml);
  const clusters = [];
  let current = [];

  for (const token of tokens) {
    if (token.type === "tab") {
      if (clusterHasText(current)) {
        clusters.push(current);
        current = [];
      }
      continue;
    }

    current.push(token);
  }

  if (clusterHasText(current)) {
    clusters.push(current);
  }

  const endIndex = Number.isInteger(clusterEndIndex) ? clusterEndIndex : clusterIndex;
  const selectedClusters = clusters.slice(clusterIndex, endIndex + 1);
  if (selectedClusters.length === 0) return replaceTextRuns(xml, value);

  const textTokens = selectedClusters.flatMap((cluster) =>
    cluster.filter((token) => token.type === "text"),
  );
  const target = textTokens.find((token) => token.text.trim()) ?? textTokens[0];
  if (!target) return xml;

  let result = xml;
  for (const token of [...textTokens].sort((a, b) => b.start - a.start)) {
    const replacement = `<w:t${withPreserveSpace(token.attrs)}>${escapeXml(token === target ? value : "")}</w:t>`;
    result = `${result.slice(0, token.start)}${replacement}${result.slice(token.end)}`;
  }

  return result;
}

function replaceTextClusterValues(xml, variables) {
  const tokens = textAndTabTokens(xml);
  const clusters = [];
  let current = [];

  for (const token of tokens) {
    if (token.type === "tab") {
      if (clusterHasText(current)) {
        clusters.push(current);
        current = [];
      }
      continue;
    }

    current.push(token);
  }

  if (clusterHasText(current)) {
    clusters.push(current);
  }

  const tokenValues = new Map();
  for (const variable of variables) {
    const startIndex = variable.source.clusterIndex;
    const endIndex = Number.isInteger(variable.source.clusterEndIndex)
      ? variable.source.clusterEndIndex
      : startIndex;
    const selectedClusters = clusters.slice(startIndex, endIndex + 1);
    const textTokens = selectedClusters.flatMap((cluster) =>
      cluster.filter((token) => token.type === "text"),
    );
    const target = textTokens.find((token) => token.text.trim()) ?? textTokens[0];
    if (!target) continue;

    for (const token of textTokens) {
      tokenValues.set(token, token === target ? `{${variable.name}}` : "");
    }
  }

  let result = xml;
  for (const [token, value] of [...tokenValues.entries()].sort(
    ([a], [b]) => b.start - a.start,
  )) {
    const replacement = `<w:t${withPreserveSpace(token.attrs)}>${escapeXml(value)}</w:t>`;
    result = `${result.slice(0, token.start)}${replacement}${result.slice(token.end)}`;
  }

  return result;
}

function removeBlocks(xml, blockIds) {
  let result = xml;
  const ids = new Set((blockIds ?? []).filter(Boolean));
  if (ids.size === 0) return result;

  const blocks = scanDocxBody(result, { includeXml: true }).sections;
  for (const block of blocks) {
    if (!ids.has(block.blockId) || !block.xml) continue;
    result = replaceNth(result, block.xml, "");
  }

  return result;
}

function textAndTabTokens(xml) {
  const tokens = [];
  const regex = /<w:t\b([^>]*)>([\s\S]*?)<\/w:t>|<w:tab\s*\/>/g;
  let match;
  let index = 0;

  while ((match = regex.exec(xml)) !== null) {
    if (match[0].startsWith("<w:tab")) {
      tokens.push({
        type: "tab",
        start: match.index,
        end: match.index + match[0].length,
      });
      continue;
    }

    tokens.push({
      type: "text",
      index,
      start: match.index,
      end: match.index + match[0].length,
      attrs: match[1],
      text: unescapeXml(match[2] ?? ""),
    });
    index += 1;
  }

  return tokens;
}

function clusterHasText(cluster) {
  return cluster.some((token) => token.type === "text" && token.text.trim());
}

function labelPrefixEnd(text) {
  const separator = text.indexOf(":");
  if (separator === -1) return -1;

  let end = separator + 1;
  while (end < text.length && /\s/.test(text[end])) {
    end += 1;
  }

  return end;
}

function withPreserveSpace(attrs) {
  const withoutSpace = String(attrs ?? "").replace(/\s+xml:space="[^"]*"/g, "");
  return `${withoutSpace} xml:space="preserve"`;
}

function replaceNth(source, search, replacement) {
  const index = source.indexOf(search);
  if (index === -1) return source;
  return `${source.slice(0, index)}${replacement}${source.slice(index + search.length)}`;
}

function generateTaggedStructure(classification) {
  return {
    variables: (classification.variables ?? [])
      .filter((variable) => !variable.defaultOnly)
      .map((variable) => ({
        name: variable.name,
        label: variable.label,
        locked: Boolean(variable.locked),
        binding: variable.binding,
        source: variable.source,
      })),
    loops: (classification.loops ?? [])
      .filter((loop) => !loop.defaultOnly)
      .map((loop) => ({
        name: loop.name,
        label: loop.label,
        minRows: loop.minRows ?? 1,
        maxRows: loop.maxRows ?? 40,
        source: loop.source,
        fields: (loop.fields ?? []).map((field) => ({
          name: field.name,
          locked: Boolean(field.locked),
          cellIndex: field.cellIndex,
          binding: field.binding,
        })),
      })),
    removeBlocks: classification.removeBlocks ?? [],
  };
}

function buildCompiledPath(originalPath) {
  const parsed = path.parse(originalPath);
  return path.join(parsed.dir, `${parsed.name}.compiled${parsed.ext}`);
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function unescapeXml(str) {
  return String(str)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

module.exports = {
  applyTagsToDocx,
  buildCompiledPath,
  generateTaggedStructure,
  escapeXml,
};
