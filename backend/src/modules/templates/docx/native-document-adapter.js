"use strict";

const { readAnnotationKeyFromHighlight } = require("@syllabus-system/shared");
const { groupTabularParagraphs } = require("./tabular");

const PROTECTED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const DEFAULT_LIST_INDENT_STEP_TWIPS = 720;

function mergeProperties(...sources) {
  const output = {};
  for (const source of sources) {
    if (!source || typeof source !== "object" || Array.isArray(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (PROTECTED_KEYS.has(key) || key === "type" || key === "bFromDocument") continue;
      if (value && typeof value === "object" && !Array.isArray(value)) {
        output[key] = mergeProperties(output[key], value);
      } else if (value !== undefined) {
        output[key] = value;
      }
    }
  }
  return output;
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  return value == null ? [] : [value];
}

function numericValue(value, fallback = 0) {
  const candidate = value && typeof value === "object"
    ? value.val ?? value.w ?? value.value
    : value;
  const numeric = Number(candidate);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function getStyleProperties(styleId, key, styles, visited = new Set()) {
  if (styleId == null || visited.has(String(styleId))) return {};
  const style = styles?.[String(styleId)];
  if (!style) return {};
  visited.add(String(styleId));
  return mergeProperties(
    getStyleProperties(style.basedOn, key, styles, visited),
    style[key],
  );
}

function paragraphProperties(paragraph, styles, defaultParagraphProperties) {
  const direct = paragraph?.pPr ?? {};
  const styleId = direct.pStyle;
  return mergeProperties(
    defaultParagraphProperties,
    getStyleProperties(styleId, "pPr", styles),
    direct,
  );
}

function paragraphRunProperties(paragraph, styles, defaultRunProperties) {
  const styleId = paragraph?.pPr?.pStyle;
  // In Builder's native JSON, paragraph.rPr can describe the paragraph mark's
  // typing state rather than the formatting of its text runs. Using it here
  // made otherwise regular final runs inherit bold from that mark.
  return mergeProperties(
    defaultRunProperties,
    getStyleProperties(styleId, "rPr", styles),
  );
}

function runProperties(run, paragraphDefaults, styles) {
  const direct = run?.rPr ?? {};
  return mergeProperties(
    paragraphDefaults,
    getStyleProperties(direct.rStyle, "rPr", styles),
    direct,
  );
}

function enabled(value) {
  if (value && typeof value === "object") value = value.val ?? value.value;
  if (typeof value === "string") return !["", "0", "false", "off", "none", "no"].includes(value.toLowerCase());
  return Boolean(value);
}

function colorHex(properties) {
  const color = properties?.color;
  if (color && !color.auto && [color.r, color.g, color.b].every((value) => Number.isFinite(Number(value)))) {
    return `#${[color.r, color.g, color.b].map((value) => Number(value).toString(16).padStart(2, "0")).join("")}`;
  }
  const rgba = properties?.uniFill?.fill?.color?.rgba;
  if (rgba && [rgba.red, rgba.green, rgba.blue].every((value) => Number.isFinite(Number(value)))) {
    return `#${[rgba.red, rgba.green, rgba.blue].map((value) => Number(value).toString(16).padStart(2, "0")).join("")}`;
  }
  return undefined;
}

function formattedRun(text, properties, annotationDimensions) {
  const run = { text };
  if (properties.b !== undefined) run.bold = enabled(properties.b);
  if (properties.i !== undefined) run.italic = enabled(properties.i);
  if (properties.u !== undefined) run.underline = enabled(properties.u);
  if (properties.strike !== undefined || properties.dstrike !== undefined) {
    run.strikeout = enabled(properties.strike) || enabled(properties.dstrike);
  }
  if (properties.vertAlign) run.vertAlign = String(properties.vertAlign);
  const fontSize = numericValue(properties.sz, NaN) / 2;
  if (Number.isFinite(fontSize) && fontSize > 0) run.fontSize = fontSize;
  const family = properties.rFonts?.ascii ?? properties.rFonts?.hAnsi ?? properties.rFonts?.cs;
  if (typeof family === "string" && family) run.fontFamily = family;
  const color = colorHex(properties);
  if (color) run.color = color;
  // Palette highlights map back through the configured dimensions when the
  // caller supplies them; otherwise only the three built-ins map. Every other
  // w:highlight value is ignored, exactly as before the annotation layer.
  const highlight = properties.highlight && typeof properties.highlight === "object"
    ? properties.highlight.val ?? properties.highlight.value
    : properties.highlight;
  const annotation = readAnnotationKeyFromHighlight(highlight, annotationDimensions);
  if (annotation) run.annotation = annotation;
  return run;
}

function inlineText(node) {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!node || typeof node !== "object") return "";
  if (node.type === "tab") return "\t";
  if (node.type === "break") return "\n";
  if (node.type === "instrText" || node.type === "fldChar" || node.type === "endRun") return "";
  return asArray(node.content).map(inlineText).join("");
}

function collectRuns(children, paragraphDefaults, styles, annotationDimensions) {
  const runs = [];
  function visit(node, inheritedProperties) {
    if (!node || typeof node !== "object") return;
    if (node.type === "run") {
      const properties = runProperties(node, inheritedProperties, styles);
      const text = inlineText(node);
      if (text) runs.push(formattedRun(text, properties, annotationDimensions));
      return;
    }
    if (node.type === "endRun" || node.type === "paraDrawing") return;
    const nextProperties = node.type === "inlineLvlSdt"
      ? mergeProperties(inheritedProperties, node.sdtPr?.rPr)
      : inheritedProperties;
    for (const child of asArray(node.content)) visit(child, nextProperties);
  }
  for (const child of asArray(children)) visit(child, paragraphDefaults);
  return runs;
}

function paragraphSpacing(properties, explicitSpacing) {
  const spacing = properties?.spacing;
  if (!spacing) return {};
  const result = {};
  // Keep document defaults for line height, but only apply margins that the
  // paragraph or its style explicitly declares. Repeating the document's
  // default 10pt after-spacing on every HTML paragraph makes imported fields
  // much taller than the source table.
  if (explicitSpacing?.before != null) result.before = numericValue(spacing.before) / 20;
  if (explicitSpacing?.after != null) result.after = numericValue(spacing.after) / 20;
  const line = numericValue(spacing.line, NaN);
  if (Number.isFinite(line) && line > 0) {
    result.lineRule = spacing.lineRule;
    result.line = spacing.lineRule === "auto" ? line / 240 : line / 20;
  }
  return result;
}

function ordinalValue(value, format) {
  if (format === "lowerLetter" || format === "upperLetter") {
    let remaining = value;
    let result = "";
    while (remaining > 0 && result.length < 16) {
      remaining -= 1;
      result = String.fromCharCode(97 + (remaining % 26)) + result;
      remaining = Math.floor(remaining / 26);
    }
    return format === "upperLetter" ? result.toUpperCase() : result;
  }
  if (format === "lowerRoman" || format === "upperRoman") {
    let remaining = value;
    let result = "";
    for (const [amount, symbol] of [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]]) {
      while (remaining >= amount && result.length < 32) {
        remaining -= amount;
        result += symbol;
      }
    }
    return format === "upperRoman" ? result.toUpperCase() : result;
  }
  if (format === "decimalZero") return String(value).padStart(2, "0");
  return String(value);
}

function numericOrdinal(marker) {
  if (/^\d+$/.test(marker)) return Number(marker);
  if (/^[a-z]+$/i.test(marker)) {
    return [...marker.toLowerCase()].reduce((sum, char) => sum * 26 + char.charCodeAt(0) - 96, 0);
  }
  if (/^[ivxlcdm]+$/i.test(marker)) {
    const values = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
    return [...marker.toLowerCase()].reduce((sum, char, index, letters) => sum + (values[char] < (values[letters[index + 1]] || 0) ? -values[char] : values[char]), 0);
  }
  return 1;
}

function listDefinition(nativeDocument, paragraphProps, numberingState, paragraphIndent) {
  const numProperties = paragraphProps?.numPr;
  if (!numProperties || numProperties.numId == null) return null;
  const numId = String(numProperties.numId);
  if (numId === "0") return null;
  const declaredLevelIndex = Math.min(8, Math.max(0, numericValue(numProperties.ilvl)));
  const instance = nativeDocument.numbering?.num?.[numId];
  const abstract = nativeDocument.numbering?.abstractNum?.[String(instance?.abstractNumId)];
  const levels = asArray(abstract?.lvl);
  const baseLevel = levels.find((entry) => numericValue(entry.ilvl, -1) === declaredLevelIndex) ?? {};
  const baseIndent = numericValue(baseLevel.pPr?.ind?.left ?? baseLevel.pPr?.ind?.start, 0);
  const paragraphIndentValue = numericValue(paragraphIndent?.left ?? paragraphIndent?.start, NaN);
  let levelIndex = declaredLevelIndex;

  // Some Word documents keep numPr.ilvl at zero but express nested list depth
  // with a direct paragraph indent. Compare it with the numbering definition
  // so those paragraphs retain their hierarchy when converted to HTML.
  if (Number.isFinite(paragraphIndentValue) && paragraphIndentValue > baseIndent) {
    const orderedLevels = levels
      .map((entry) => ({
        index: numericValue(entry.ilvl, -1),
        indent: numericValue(entry.pPr?.ind?.left ?? entry.pPr?.ind?.start, NaN),
      }))
      .filter((entry) => entry.index >= 0 && Number.isFinite(entry.indent))
      .sort((left, right) => left.index - right.index);
    const nextLevelIndent = orderedLevels.find((entry) => entry.index === declaredLevelIndex + 1)?.indent;
    const adjacentIndentSteps = orderedLevels.flatMap((entry, index) => {
      const next = orderedLevels[index + 1];
      return next?.index === entry.index + 1 && next.indent > entry.indent
        ? [next.indent - entry.indent]
        : [];
    }).sort((left, right) => left - right);
    const indentStep = nextLevelIndent > baseIndent
      ? nextLevelIndent - baseIndent
      : adjacentIndentSteps[0] ?? DEFAULT_LIST_INDENT_STEP_TWIPS;
    const inferredSteps = Math.round((paragraphIndentValue - baseIndent) / indentStep);
    if (inferredSteps > 0) levelIndex = Math.min(8, declaredLevelIndex + inferredSteps);
  }

  const override = asArray(instance?.lvlOverride).find((entry) => numericValue(entry.ilvl, -1) === declaredLevelIndex);
  const level = mergeProperties(baseLevel, override?.lvl);
  const format = String(level.numFmt?.val ?? "decimal");
  if (format === "none") return null;
  const startAt = numericValue(override?.startOverride ?? level.start, 1) || 1;
  let counters = numberingState.get(numId);
  if (!counters) {
    counters = [];
    numberingState.set(numId, counters);
  }
  const value = counters[declaredLevelIndex] == null ? startAt : counters[declaredLevelIndex] + 1;
  counters[declaredLevelIndex] = value;
  for (let deeper = declaredLevelIndex + 1; deeper < counters.length; deeper += 1) counters[deeper] = undefined;

  const markerTemplate = String(level.lvlText ?? (format === "bullet" ? "•" : "%1."));
  const marker = markerTemplate.replace(/%([1-9])/g, (_match, numberText) => {
    const index = Number(numberText) - 1;
    const referenced = index === declaredLevelIndex ? value : (counters[index] ?? numericValue(levels[index]?.start, 1));
    const referencedFormat = String(levels[index]?.numFmt?.val ?? format);
    return ordinalValue(referenced, referencedFormat);
  });
  const suffix = level.suff === "nothing" ? "" : "\t";
  const bullet = format === "bullet";
  const style = bullet
    ? (/[–-]/.test(marker) ? "dash" : /✓/.test(marker) ? "check" : /[◦o]/i.test(marker) ? "circle" : /[▪]/.test(marker) ? "square" : "disc")
    : (/%[1-9].*%[1-9]/.test(markerTemplate) ? "outline" : ({ lowerLetter: "alpha-lower", upperLetter: "alpha-upper", lowerRoman: "roman-lower", upperRoman: "roman-upper" }[format] ?? "decimal"));
  const visibleMarker = bullet ? marker : marker.replace(/\s+$/g, "");
  const prefix = visibleMarker + suffix;
  const indentation = mergeProperties(paragraphProps.ind, level.pPr?.ind, paragraphIndent);
  const indentLeft = numericValue(indentation.left ?? indentation.start, NaN) / 20;
  const hanging = indentation.hanging != null
    ? numericValue(indentation.hanging) / 20
    : -numericValue(indentation.firstLine, 0) / 20;
  return {
    prefix,
    list: {
      id: numId,
      level: levelIndex,
      kind: bullet ? "bullet" : "ordered",
      format,
      style,
      start: numericOrdinal(visibleMarker.replace(/[.)]+$/, "")),
      markerLength: prefix.length,
      ...(style === "outline" && /\d$/.test(visibleMarker) ? { trailingDot: false } : {}),
      ...(Number.isFinite(indentLeft) && Math.abs(indentLeft) <= 2000 && hanging >= 0 && hanging <= 2000
        ? { indentLeft, hanging } : {}),
    },
  };
}

function tabularCells(runs, align, spacing) {
  const text = runs.map((run) => run.text).join("");
  if (!text.includes("\t")) return { cells: [], formats: [] };
  const cells = [];
  const formats = [];
  const boundaries = [];
  let offset = 0;
  for (const run of runs) {
    boundaries.push({ start: offset, end: offset + run.text.length, run });
    offset += run.text.length;
  }
  let start = 0;
  for (let end = 0; end <= text.length; end += 1) {
    if (end !== text.length && text[end] !== "\t") continue;
    const value = text.slice(start, end);
    if (value.trim()) {
      const cellRuns = boundaries.flatMap(({ start: runStart, end: runEnd, run }) => {
        const from = Math.max(start, runStart);
        const to = Math.min(end, runEnd);
        return to > from ? [{ ...run, text: run.text.slice(from - runStart, to - runStart) }] : [];
      });
      cells.push(value.trim());
      formats.push({ align, spacing, runs: cellRuns });
    }
    start = end + 1;
  }
  return { cells, formats };
}

function paragraphModel(paragraph, nativeDocument, state, { bodyIndex, inShape = false, preserveEmpty = false } = {}) {
  const pPr = paragraphProperties(paragraph, state.styles, state.defaultParagraphProperties);
  const directPPr = paragraph?.pPr ?? {};
  const stylePPr = getStyleProperties(directPPr.pStyle, "pPr", state.styles);
  const explicitSpacing = mergeProperties(stylePPr, directPPr).spacing;
  const rPr = paragraphRunProperties(paragraph, state.styles, state.defaultRunProperties);
  let runs = collectRuns(paragraph.content, rPr, state.styles, state.annotationDimensions);
  const paragraphIndent = mergeProperties(stylePPr, directPPr).ind;
  const listInfo = listDefinition(nativeDocument, pPr, state.numberingState, paragraphIndent);
  if (listInfo) {
    if (runs.length) runs[0] = { ...runs[0], text: listInfo.prefix + runs[0].text };
    else runs = [{ text: listInfo.prefix }];
  }
  const fullText = runs.map((run) => run.text).join("").replace(/\r\n?/g, "\n").trim();
  if (!fullText && !preserveEmpty) return null;
  const paragraphRuns = fullText ? runs : [];

  const align = pPr.jc ? String(pPr.jc) : undefined;
  const spacing = paragraphSpacing(pPr, explicitSpacing);
  const fontSize = numericValue(rPr.sz, NaN) / 2;
  const tab = tabularCells(paragraphRuns, align, spacing);
  const paragraphNumber = ++state.paragraphCount;
  const section = {
    id: `p_${paragraphNumber}`,
    blockId: `p_${paragraphNumber}`,
    type: "paragraph",
    text: fullText.slice(0, 60),
    fullText,
    ...(fullText ? {} : { blankParagraph: true }),
    hasListFormat: Boolean(listInfo),
    align,
    spacing,
    ...(Number.isFinite(fontSize) && fontSize > 0 ? { fontSize } : {}),
    runs: paragraphRuns,
    tabCells: tab.cells,
    tabCellFormats: tab.formats,
    tabCellCount: tab.cells.length,
    numbered: Boolean(pPr.numPr),
    tabStopCount: asArray(pPr.tabs?.tab ?? pPr.tabs).length,
    indLeft: numericValue(pPr.ind?.left) / 20,
    position: bodyIndex,
    ...(listInfo ? { list: listInfo.list } : {}),
    ...(inShape ? { inShape: true } : {}),
  };
  if (Number.isInteger(bodyIndex) && !inShape) section.bodyIndex = bodyIndex;
  return section;
}

function blockChildren(container) {
  if (Array.isArray(container)) return container;
  if (Array.isArray(container?.content)) return container.content;
  if (Array.isArray(container?.content?.content)) return container.content.content;
  return [];
}

function tablePlainText(table, preserveEmptyParagraphs = false) {
  return asArray(table?.content).map((row) => asArray(row?.content).map((cell) => {
    const blocks = blockChildren(cell?.content);
    const parts = blocks.map((block) => block.type === "paragraph"
      ? paragraphText(block)
      : block.type === "table" ? tablePlainText(block, preserveEmptyParagraphs) : "");
    return preserveEmptyParagraphs ? parts.join("\n") : parts.filter(Boolean).join("\n");
  }).join("\t")).join("\n");
}

function paragraphText(paragraph) {
  return collectRuns(paragraph?.content, paragraph?.rPr ?? {}, {}).map((run) => run.text).join("").trim();
}

function mergedCellText(paragraphs, nestedTables, preserveEmptyParagraphs = false) {
  const paragraphTextParts = paragraphs.map((paragraph) => paragraph.fullText);
  const nestedText = nestedTables.map((table) => tablePlainText(table, preserveEmptyParagraphs));
  if (preserveEmptyParagraphs) return [...paragraphTextParts, ...nestedText.filter((text) => text !== "")].join("\n");
  return [...paragraphTextParts, ...nestedText].filter(Boolean).join("\n").trim();
}

function cellFormat(paragraphs) {
  if (paragraphs.length === 0) return null;
  const [first, ...rest] = paragraphs;
  return {
    align: first.align,
    spacing: first.spacing,
    ...(Number.isFinite(first.fontSize) ? { fontSize: first.fontSize } : {}),
    runs: first.runs,
    ...(rest.length ? {
      extraParagraphs: rest.map((paragraph) => ({
        align: paragraph.align,
        spacing: paragraph.spacing,
        ...(Number.isFinite(paragraph.fontSize) ? { fontSize: paragraph.fontSize } : {}),
        runs: paragraph.runs,
        ...(paragraph.list ? { list: paragraph.list } : {}),
      })),
    } : {}),
    ...(first.list ? { list: first.list } : {}),
  };
}

function tableCellTopology(rows, table) {
  const grid = asArray(table?.tblGrid);
  const gridWidths = grid.map((column) => numericValue(column?.w, 0));
  let columns = grid.length;
  const topologyRows = rows.map((row) => {
    const rowProperties = row?.trPr ?? {};
    let column = numericValue(rowProperties.gridBefore, 0);
    const cells = asArray(row?.content).filter((cell) => cell?.type === "tblCell").map((cell) => {
      const properties = cell.tcPr ?? {};
      const colspan = Math.max(1, numericValue(properties.gridSpan, 1));
      const startColumn = column;
      column += colspan;
      return {
        column: startColumn,
        colspan,
        rowspan: 1,
        continuation: properties.vMerge === "continue" || properties.vMerge?.val === "continue",
        mergeStart: properties.vMerge === "restart" || properties.vMerge?.val === "restart",
      };
    });
    column += numericValue(rowProperties.gridAfter, 0);
    columns = Math.max(columns, column);
    return cells;
  });

  for (let rowIndex = 0; rowIndex < topologyRows.length; rowIndex += 1) {
    for (const cell of topologyRows[rowIndex]) {
      if (!cell.mergeStart) continue;
      for (let nextRow = rowIndex + 1; nextRow < topologyRows.length; nextRow += 1) {
        const continuation = topologyRows[nextRow].find((candidate) => candidate.column === cell.column && candidate.continuation);
        if (!continuation) break;
        cell.rowspan += 1;
      }
    }
    for (const cell of topologyRows[rowIndex]) delete cell.mergeStart;
  }

  return {
    columns,
    gridWidths: gridWidths.length === columns ? gridWidths : [],
    rows: topologyRows,
  };
}

function tableModel(table, position, tableNumber, nativeDocument, state, preserveEmptyParagraphs = false) {
  const rows = asArray(table?.content).filter((row) => row?.type === "tblRow");
  const fullRows = [];
  const cellFormats = [];
  const cellParagraphs = [];
  for (const row of rows) {
    const rowTexts = [];
    const rowFormats = [];
    const rowParagraphs = [];
    for (const cell of asArray(row.content).filter((entry) => entry?.type === "tblCell")) {
      const blocks = blockChildren(cell.content);
      rowParagraphs.push(blocks.flatMap((block, paragraphIndex) => block?.type === "paragraph"
        ? [{ paragraphIndex, text: paragraphText(block) }]
        : []));
      const paragraphs = blocks.filter((block) => block?.type === "paragraph")
        .map((paragraph) => paragraphModel(paragraph, nativeDocument, state, {
          bodyIndex: position,
          preserveEmpty: preserveEmptyParagraphs,
        }))
        .filter(Boolean);
      const nestedTables = blocks.filter((block) => block?.type === "table");
      rowTexts.push(mergedCellText(paragraphs, nestedTables, preserveEmptyParagraphs));
      rowFormats.push(cellFormat(paragraphs));
    }
    fullRows.push(rowTexts);
    cellFormats.push(rowFormats);
    cellParagraphs.push(rowParagraphs);
  }

  const maxCols = tableCellTopology(rows, table).columns;
  const headerRow = fullRows[0] ?? [];
  let headerRowIndex = 0;
  let header = headerRow;
  if (fullRows.length > 1 && headerRow.length === 1 && maxCols > 1 && fullRows[1].length > 1) {
    header = fullRows[1];
    headerRowIndex = 1;
  }
  return {
    id: `tbl_${tableNumber}`,
    blockId: `tbl_${tableNumber}`,
    type: "table",
    rows: rows.length,
    cols: maxCols,
    headerRowIndex,
    headerTexts: header.map((text) => text.slice(0, 60)),
    cellPreview: fullRows.slice(0, 5).map((row) => row.map((text) => text.slice(0, 60))),
    fullRows,
    cellFormats,
    cellParagraphs,
    cellTopology: tableCellTopology(rows, table),
    repeatable: rows.length > 2,
    position,
  };
}

function shapeParagraphs(node, nativeDocument, state, bodyIndex, output, preserveEmptyParagraphs = false, visited = new Set()) {
  if (!node || typeof node !== "object" || visited.has(node)) return;
  visited.add(node);
  if (node.type === "paragraph") {
    const section = paragraphModel(node, nativeDocument, state, {
      bodyIndex,
      inShape: true,
      preserveEmpty: preserveEmptyParagraphs,
    });
    if (section) output.push(section);
    return;
  }
  if (node.type === "run" || node.type === "table") return;
  for (const child of asArray(node.content)) shapeParagraphs(child, nativeDocument, state, bodyIndex, output, preserveEmptyParagraphs, visited);
  if (node.graphic && typeof node.graphic === "object") shapeParagraphs(node.graphic, nativeDocument, state, bodyIndex, output, preserveEmptyParagraphs, visited);
}

function toSemanticStructure(nativeDocument, { preserveEmptyParagraphs = false, annotationDimensions } = {}) {
  if (nativeDocument?.openError) throw new Error(nativeDocument.openError);
  if (!nativeDocument || !Array.isArray(nativeDocument.content)) {
    throw new Error("Document Builder returned an invalid native document representation.");
  }
  const state = {
    styles: nativeDocument.styles ?? {},
    defaultParagraphProperties: nativeDocument.paraPr ?? {},
    defaultRunProperties: nativeDocument.textPr ?? {},
    numberingState: new Map(),
    paragraphCount: 0,
    tableCount: 0,
    annotationDimensions,
  };
  const sections = [];
  const blankBodyIndices = [];
  for (let bodyIndex = 0; bodyIndex < nativeDocument.content.length; bodyIndex += 1) {
    const element = nativeDocument.content[bodyIndex];
    if (element?.type === "paragraph") {
      const paragraph = paragraphModel(element, nativeDocument, state, { bodyIndex, preserveEmpty: preserveEmptyParagraphs });
      if (paragraph) {
        sections.push(paragraph);
        if (paragraph.blankParagraph) blankBodyIndices.push(bodyIndex);
      }
      else {
        blankBodyIndices.push(bodyIndex);
        shapeParagraphs(element, nativeDocument, state, bodyIndex, sections, preserveEmptyParagraphs);
      }
    } else if (element?.type === "table") {
      state.tableCount += 1;
      sections.push(tableModel(element, bodyIndex, state.tableCount, nativeDocument, state, preserveEmptyParagraphs));
    } else {
      shapeParagraphs(element, nativeDocument, state, bodyIndex, sections, preserveEmptyParagraphs);
    }
  }

  for (const drawing of nativeDocument.drawingContents ?? []) {
    const children = blockChildren(drawing.content);
    const drawingParagraphs = [];
    const collectParagraphs = (elements, rootIndex) => {
      elements.forEach((child, index) => {
        const paragraphIndex = rootIndex ?? index;
        if (child?.type === "paragraph") drawingParagraphs.push({ child, paragraphIndex });
        else if (child?.type === "blockLvlSdt") collectParagraphs(blockChildren(child.sdtContent ?? child.content), paragraphIndex);
      });
    };
    collectParagraphs(children);
    for (const [ordinal, { child, paragraphIndex }] of drawingParagraphs.entries()) {
      const section = paragraphModel(child, nativeDocument, state, {
        bodyIndex: drawing.bodyIndex,
        inShape: true,
        preserveEmpty: preserveEmptyParagraphs,
      });
      if (!section) continue;
      section.id = section.blockId = `drawing_${drawing.drawingIndex}_p_${ordinal}`;
      section.drawingIndex = drawing.drawingIndex;
      section.drawingParagraphIndex = paragraphIndex;
      section.drawingParagraphCount = children.length;
      sections.push(section);
    }
  }
  sections.sort((left, right) => left.position - right.position);

  return {
    sections: groupTabularParagraphs(sections),
    blankBodyIndices,
    bodyElementCount: nativeDocument.content.length,
  };
}

module.exports = { toSemanticStructure };
