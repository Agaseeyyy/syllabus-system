// File-text extraction for DOCX syllabus imports.
const path = require("node:path");
const { AppError } = require("../../../shared/utils/AppError");
const { ANNOTATION_ATTRIBUTE, normalizeAnnotationMarkKey } = require("@syllabus-system/shared");
const { extractSemanticStructure } = require("../../templates");
const { detectListMarker, normalizeListParagraphs, stripListMarker, renderListParagraphs } = require("./list-format");

/**
 * Extract importable sections from an uploaded DOCX syllabus.
 * @param {string} filePath absolute path to a .docx file
 * @returns {Promise<Array<{type: "paragraph"|"table", ...}>>} sections in document order
 * @throws {AppError} 400 when the file is unsupported or extraction fails
 */
async function extractImportedSections(filePath, options = {}) {
  if (path.extname(filePath).toLowerCase() !== ".docx") {
    throw new AppError("Only .docx files are permitted.", 400);
  }

  // extractSemanticStructure resolves to { sections: [...] }, never a bare array.
  const result = await extractSemanticStructure(filePath, {
    preserveEmptyParagraphs: true,
    annotationDimensions: options.annotationDimensions,
  });
  const sections = Array.isArray(result) ? result : result?.sections;
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new AppError("Could not extract text from file", 400);
  }
  return sections;
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeComparisonText(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[\t ]+/g, " ").trim())
    .join("\n");
}

function serializeRuns(runs) {
  if (!Array.isArray(runs) || runs.length === 0) return null;
  return runs.map((run) => {
    const text = escapeHtml(String(run?.text ?? "").replace(/\uf0b7/g, "•")).replace(/\r\n?|\n/g, "<br>");
    const tags = [
      run?.bold ? "strong" : null,
      run?.italic ? "em" : null,
      run?.underline ? "u" : null,
      run?.strikeout ? "s" : null,
      run?.vertAlign === "superscript" ? "sup" : null,
      run?.vertAlign === "subscript" ? "sub" : null,
    ].filter(Boolean);
    let html = tags.reduceRight((content, tag) => `<${tag}>${content}</${tag}>`, text);
    const styles = [];
    if (Number.isFinite(run?.fontSize) && run.fontSize >= 4 && run.fontSize <= 96) styles.push(`font-size:${run.fontSize}pt`);
    if (run?.fontFamily && /^[a-z0-9 ,._-]+$/i.test(run.fontFamily) && !/symbol|wingdings/i.test(run.fontFamily)) styles.push(`font-family:${run.fontFamily}`);
    if (/^#[a-f0-9]{6}$/i.test(run?.color ?? "")) styles.push(`color:${run.color}`);
    if (styles.length) html = `<span style="${styles.join(";")}">${html}</span>`;
    // Same contract as run-format-html.js: the annotation span is outermost and
    // never nests over markup that already carries a key (the inner tag wins).
    const annotation = normalizeAnnotationMarkKey(run?.annotation);
    if (annotation && !/data-annotation=/i.test(html)) {
      html = `<span ${ANNOTATION_ATTRIBUTE}="${annotation}">${html}</span>`;
    }
    return html;
  }).join("");
}

function serializeFormattedParagraph(text, format) {
  const paragraphText = String(text ?? "");
  if (!format?.listNormalized) {
    const sourceParagraphs = [format || {}, ...(format?.extraParagraphs || [])]
      .map((paragraph) => ({ ...paragraph, runs: Array.isArray(paragraph?.runs) ? paragraph.runs : [] }));
    const sourceText = sourceParagraphs.map((paragraph) => (paragraph.runs || []).map((run) => String(run.text ?? "")).join("")).join("\n");
    const paragraphs = normalizeComparisonText(sourceText) === normalizeComparisonText(paragraphText)
      ? sourceParagraphs.map((paragraph) => ({ ...paragraph, extraParagraphs: [] }))
      : [{ ...format, extraParagraphs: [], runs: [{ text: paragraphText }] }];
    const normalized = normalizeListParagraphs(paragraphs);
    if (normalized.some((paragraph) => paragraph.list)) {
      return renderListParagraphs(normalized, (paragraph) => serializeFormattedParagraph(
        paragraph.runs.map((run) => String(run.text ?? "")).join(""), { ...paragraph, listNormalized: true, listContentOnly: true },
      ));
    }
  }
  const formattedRuns = serializeRuns(format?.runs);
  const runText = Array.isArray(format?.runs)
    ? format.runs.map((run) => String(run?.text ?? "")).join("")
    : "";
  const extraParagraphs = Array.isArray(format?.extraParagraphs) ? format.extraParagraphs : [];
  const formattedText = [runText, ...extraParagraphs.map((paragraph) =>
    (paragraph?.runs ?? []).map((run) => String(run?.text ?? "")).join(""),
  )].join("\n");
  const matchesSource = normalizeComparisonText(formattedText) === normalizeComparisonText(paragraphText);
  const alignments = { left: "left", start: "left", center: "center", right: "right", both: "justify" };
  const align = format?.list && format.align === "both"
    ? "left"
    : alignments[format?.align];
  const styles = align ? [`text-align:${align}`] : [];
  // Clear the destination template's paragraph margins when the source has no
  // explicit value; otherwise its default spacing leaks into imported text.
  styles.push(`margin-top:${Number.isFinite(format?.spacing?.before) ? format.spacing.before : 0}pt`);
  styles.push(`margin-bottom:${Number.isFinite(format?.spacing?.after) ? format.spacing.after : 0}pt`);
  if (Number.isFinite(format?.spacing?.line) && format.spacing.line > 0) styles.push(`line-height:${format.spacing.line}${format.spacing.lineRule === "auto" ? "" : "pt"}`);
  if (Number.isFinite(format?.fontSize) && format.fontSize >= 4 && format.fontSize <= 96) styles.push(`font-size:${format.fontSize}pt`);
  const style = styles.length ? ` style="${styles.join(";")}"` : "";

  if (format?.list) {
    // Generated Word numbering appears in GetText()/readRuns, but belongs to
    // the list node, not the editable text. Keep the original run styling.
    const marker = /^\s*(?:\(?[\dA-Za-z]+(?:\.\d+)*[.)]|[•\uf0b7◦▪✓–-])\s+/;
    const markerLength = format.list.markerLength ?? ((format.runs ?? []).map((run) => String(run.text ?? "")).join("").match(marker)?.[0].length || 0);
    const runs = stripListMarker(format.runs ?? [], markerLength);
    const tag = format.list.kind === "bullet" ? "ul" : "ol";
    const start = tag === "ol" ? ` start="${format.list.start || 1}"` : "";
    const styles = { lowerLetter: "alpha-lower", upperLetter: "alpha-upper", lowerRoman: "roman-lower", upperRoman: "roman-upper", decimal: "decimal" };
    const listStyle = format.list.style || styles[format.list.format] || (tag === "ul" ? "disc" : "decimal");
    const itemText = runs.length ? serializeRuns(runs) : escapeHtml(paragraphText.replace(marker, ""));
    if (format.listContentOnly) return `<p${style}>${itemText}</p>`;
    let html = `<${tag}${start} data-list-style="${listStyle}"><li><p${style}>${itemText}</p></li></${tag}>`;
    for (let level = 0; level < Math.min(8, format.list.level || 0); level += 1) html = `<${tag} data-list-style="${listStyle}"><li>${html}</li></${tag}>`;
    const extra = extraParagraphs.map((paragraph) => serializeFormattedParagraph(
      (paragraph.runs ?? []).map((run) => String(run.text ?? "")).join(""), paragraph,
    )).join("");
    return html + extra;
  }

  if (!matchesSource) {
    return paragraphText.split("\n").map((line) => `<p${style}>${escapeHtml(line.replace(/\uf0b7/g, "•"))}</p>`).join("");
  }

  const paragraphs = [`<p${style}>${formattedRuns ?? ""}</p>`];
  for (const paragraph of extraParagraphs) {
    const text = (paragraph?.runs ?? []).map((run) => String(run?.text ?? "")).join("");
    paragraphs.push(serializeFormattedParagraph(text, paragraph));
  }
  return paragraphs.join("");
}

function sourceBlockId(section, index) {
  if (section.id != null) return String(section.id);
  if (Number.isInteger(section.pageNumber)) return `page-${section.pageNumber}`;
  if (Number.isInteger(section.position)) return `${section.source || "block"}-${section.position + 1}`;
  return `block-${index + 1}`;
}

function sourceCellId(blockId, rowIndex, cellIndex) {
  return `${blockId}:r${rowIndex}:c${cellIndex}`;
}

function isSectionHeading(text) {
  return /^[IVXLCDM]+[.)]\s+\S/i.test(String(text ?? "").trim()) && String(text).length < 200;
}

function normalizeImportedParagraphs(sections) {
  const expanded = sections.flatMap((section) => listTableParagraphs(section) ?? [section]).map((section) => ({
    ...section,
    runs: section.type === "paragraph" ? section.runs?.length ? section.runs : [{ text: section.fullText || "" }] : [],
  }));
  return normalizeListParagraphs(expanded, { splitLines: false });
}

function listTableParagraphs(section) {
  if (section.type !== "table" || !Array.isArray(section.fullRows) || section.fullRows.length < 2) return null;
  const rows = section.fullRows;
  const markerAt = (rowIndex) => {
    const row = rows[rowIndex];
    const markerText = String(row?.[0] ?? "").trim();
    const contentText = String(row?.[1] ?? "").trim();
    if (!markerText || !contentText || row.slice(2).some((cell) => String(cell ?? "").trim())) return null;
    const marker = detectListMarker(`${markerText}\t${contentText}`);
    return marker ? { ...marker, markerText, contentText } : null;
  };
  const parts = [];
  let remainder = [];
  let convertedCount = 0;
  const flushRemainder = () => {
    if (remainder.length === 0) return;
    const firstRow = remainder[0];
    const lastRow = remainder.at(-1);
    parts.push({
      ...section,
      id: `${section.id}:rows-${firstRow + 1}-${lastRow + 1}`,
      blockId: `${section.id}:rows-${firstRow + 1}-${lastRow + 1}`,
      rows: remainder.length,
      headerRowIndex: 0,
      headerTexts: (rows[firstRow] ?? []).map((text) => String(text ?? "").slice(0, 60)),
      cellPreview: remainder.slice(0, 5).map((index) => rows[index].map((text) => String(text ?? "").slice(0, 60))),
      fullRows: remainder.map((index) => rows[index]),
      cellFormats: remainder.map((index) => section.cellFormats?.[index] ?? []),
      ...(section.cellTopology ? {
        cellTopology: {
          ...section.cellTopology,
          rows: remainder.map((index) => section.cellTopology.rows[index] ?? []),
        },
      } : {}),
      repeatable: remainder.length > 2,
    });
    remainder = [];
  };
  const toListParagraph = (rowIndex, marker) => {
    const markerText = marker.markerText;
    const contentText = marker.contentText;
    const markerFormat = section.cellFormats?.[rowIndex]?.[0];
    const contentFormat = section.cellFormats?.[rowIndex]?.[1];
    const markerRuns = markerFormat?.runs?.length ? markerFormat.runs : [{ text: markerText }];
    const markerRunText = markerRuns.map((run) => String(run.text ?? "")).join("").trim();
    const runs = markerRunText === markerText
      ? [...markerRuns, { text: "\t" }, ...(contentFormat?.runs ?? [{ text: contentText }])]
      : [{ text: `${markerText}\t` }, ...(contentFormat?.runs ?? [{ text: contentText }])];
    return {
      id: `${section.id}:list-${rowIndex + 1}`,
      blockId: `${section.id}:list-${rowIndex + 1}`,
      type: "paragraph",
      fullText: `${markerText}\t${contentText}`,
      text: `${markerText} ${contentText}`.slice(0, 60),
      runs,
      ...(contentFormat?.align ? { align: contentFormat.align } : {}),
      ...(contentFormat?.spacing ? { spacing: contentFormat.spacing } : {}),
      ...(contentFormat?.extraParagraphs ? { extraParagraphs: contentFormat.extraParagraphs } : {}),
      sourceTableId: section.id,
      position: section.position,
    };
  };

  for (let rowIndex = 0; rowIndex < rows.length;) {
    const first = markerAt(rowIndex);
    let end = rowIndex + 1;
    if (first) {
      let previous = first;
      while (end < rows.length) {
        const current = markerAt(end);
        if (!current || current.kind !== first.kind || current.style !== first.style ||
          (current.kind === "ordered" && current.start !== previous.start + 1)) break;
        previous = current;
        end += 1;
      }
    }

    if (first && end - rowIndex >= 2) {
      flushRemainder();
      for (let itemRow = rowIndex; itemRow < end; itemRow += 1) {
        parts.push(toListParagraph(itemRow, markerAt(itemRow)));
      }
      convertedCount += end - rowIndex;
      rowIndex = end;
    } else {
      remainder.push(rowIndex);
      rowIndex += 1;
    }
  }
  flushRemainder();
  return convertedCount > 0 ? parts : null;
}

function cellParagraphBlocks(text, format, cellId) {
  const paragraphs = [format, ...(format?.extraParagraphs ?? [])];
  if (paragraphs.length < 2 || paragraphs.some((paragraph) => !Array.isArray(paragraph?.runs))) return [];
  const texts = paragraphs.map((paragraph) => paragraph.runs.map((run) => String(run.text ?? "")).join(""));
  if (normalizeComparisonText(texts.join("\n")) !== normalizeComparisonText(text)) return [];
  return paragraphs.map((paragraph, index) => ({
    id: `${cellId}:p${index}`,
    html: serializeFormattedParagraph(texts[index], { ...paragraph, extraParagraphs: [] }),
    kind: "cell",
    containerId: cellId,
    blankParagraph: !texts[index].trim(),
    isSectionHeading: isSectionHeading(texts[index]),
  }));
}

function serializeSectionsForLlm(sections, { includeBlockIds = false } = {}) {
  sections = normalizeImportedParagraphs(sections);
  const lines = [];
  for (let sectionIndex = 0; sectionIndex < sections.length; sectionIndex += 1) {
    const s = sections[sectionIndex];
    const sectionLines = [];
    if (s.type === "paragraph") {
      if (s.fullText || s.blankParagraph) sectionLines.push(serializeFormattedParagraph(s.fullText, s));
    } else if (s.type === "table" && Array.isArray(s.fullRows)) {
      const topology = s.cellTopology;
      const widths = topology?.gridWidths;
      const widthTotal = Array.isArray(widths) ? widths.reduce((sum, width) => sum + width, 0) : 0;
      let colgroup = "";
      if (
        Array.isArray(widths) &&
        widths.length === topology.columns &&
        widths.every((width) => Number.isFinite(width) && width > 0) &&
        widthTotal > 0
      ) {
        const percentages = widths.map((width) => Number(((width / widthTotal) * 100).toFixed(2)));
        percentages[percentages.length - 1] += 100 - percentages.reduce((sum, width) => sum + width, 0);
        colgroup = `<colgroup>${percentages.map((width) => `<col style="width:${width}%">`).join("")}</colgroup>`;
      }
      sectionLines.push(`<table>${colgroup}`);
      const occupiedUntil = [];
      for (let rowIndex = 0; rowIndex < s.fullRows.length; rowIndex += 1) {
        const row = s.fullRows[rowIndex];
        const formats = s.cellFormats?.[rowIndex] ?? [];
        const rowTopology = topology?.rows?.[rowIndex] ?? [];
        const cells = [];
        let column = 0;
        const fillMissingColumnsBefore = (target) => {
          while (column < target) {
            if ((occupiedUntil[column] ?? 0) <= rowIndex) cells.push("<td></td>");
            column += 1;
          }
        };
        for (let cellIndex = 0; cellIndex < row.length; cellIndex += 1) {
          const cellTopology = rowTopology[cellIndex];
          if (cellTopology?.continuation) {
            column = Math.max(column, cellTopology.column + cellTopology.colspan);
            continue;
          }
          const startColumn = Number.isInteger(cellTopology?.column) ? cellTopology.column : column;
          fillMissingColumnsBefore(startColumn);
          const colspan = cellTopology?.colspan ?? 1;
          const rowspan = cellTopology?.rowspan ?? 1;
          const attrs = [
            rowspan > 1 ? ` rowspan="${rowspan}"` : "",
            colspan > 1 ? ` colspan="${colspan}"` : "",
          ].join("");
          const cellId = includeBlockIds
            ? ` data-import-cell-id="${escapeHtml(sourceCellId(sourceBlockId(s, sectionIndex), rowIndex, cellIndex))}"`
            : "";
          const paragraphs = includeBlockIds ? cellParagraphBlocks(row[cellIndex], formats[cellIndex],
            sourceCellId(sourceBlockId(s, sectionIndex), rowIndex, cellIndex)) : [];
          const cellHtml = paragraphs.length
            ? paragraphs.map((paragraph) => `<div data-import-block-id="${escapeHtml(paragraph.id)}">${paragraph.html}</div>`).join("")
            : serializeFormattedParagraph(row[cellIndex], formats[cellIndex]);
          cells.push(`<td${attrs}${cellId}>${cellHtml}</td>`);
          for (let offset = 0; offset < colspan; offset += 1) {
            occupiedUntil[startColumn + offset] = Math.max(occupiedUntil[startColumn + offset] ?? 0, rowIndex + rowspan);
          }
          column = startColumn + colspan;
        }
        const columnCount = topology?.columns ?? column;
        fillMissingColumnsBefore(columnCount);
        sectionLines.push(`<tr>${cells.join("")}</tr>`);
      }
      sectionLines.push("</table>");
    }
    if (sectionLines.length === 0) continue;
    if (includeBlockIds) {
      const id = escapeHtml(sourceBlockId(s, sectionIndex));
      lines.push(`<div data-import-block-id="${id}">\n${sectionLines.join("\n")}\n</div>`);
    } else {
      lines.push(...sectionLines);
    }
  }
  return lines.join("\n").trim();
}

function buildImportSourceBlocks(sections) {
  sections = normalizeImportedParagraphs(sections);
  return sections.flatMap((section, index) => {
    const html = serializeSectionsForLlm([section]);
    if (!html) return [];
    const id = sourceBlockId(section, index);
    const blocks = [{ id, html, kind: section.type,
      ...(section.type === "paragraph" ? { containerId: "body", blankParagraph: !String(section.fullText ?? "").trim() } : {}),
      isSectionHeading: section.type === "paragraph" && isSectionHeading(section.fullText) }];
    if (section.type === "table") {
      for (let rowIndex = 0; rowIndex < (section.fullRows ?? []).length; rowIndex += 1) {
        for (let cellIndex = 0; cellIndex < section.fullRows[rowIndex].length; cellIndex += 1) {
          if (section.cellTopology?.rows?.[rowIndex]?.[cellIndex]?.continuation) continue;
          const text = section.fullRows[rowIndex][cellIndex];
          if (!String(text ?? "").trim()) continue;
          blocks.push({
            id: sourceCellId(id, rowIndex, cellIndex),
            html: serializeFormattedParagraph(text, section.cellFormats?.[rowIndex]?.[cellIndex]),
            kind: "cell",
            isSectionHeading: isSectionHeading(text),
          });
          blocks.push(...cellParagraphBlocks(text, section.cellFormats?.[rowIndex]?.[cellIndex],
            sourceCellId(id, rowIndex, cellIndex)));
        }
      }
    }
    return blocks;
  });
}

module.exports = {
  extractImportedSections,
  serializeSectionsForLlm,
  buildImportSourceBlocks,
  isSectionHeading,
};
