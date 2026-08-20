const { escXml } = require("./xml-escape");
const { inlineNodesToOoxml } = require("./inline-renderer");
const { paragraphToOoxml } = require("./paragraph-renderer");

const PCT_FULL = 5000;
const PAGE_CONTENT_DXA = 9360;

function extractWidthValue(el, $, isTable = false) {
  if (!el) return 0;
  const style = $(el).attr("style") || "";

  if (isTable) {
    const pxMatch = style.match(/(?:^|;|\s)width\s*:\s*(\d+(?:\.\d+)?)px/i);
    if (pxMatch) {
      const val = parseFloat(pxMatch[1]);
      if (val > 200) return val;
    }
    const pctMatch = style.match(/(?:^|;|\s)width\s*:\s*(\d+(?:\.\d+)?)%/i);
    if (pctMatch) return parseFloat(pctMatch[1]) * 10;
    return 0;
  }

  const pxMatch = style.match(/(?:^|;|\s)(?:min-)?width\s*:\s*(\d+(?:\.\d+)?)px/i);
  if (pxMatch) return parseFloat(pxMatch[1]);
  const pctMatch = style.match(/(?:^|;|\s)(?:min-)?width\s*:\s*(\d+(?:\.\d+)?)%/i);
  if (pctMatch) return parseFloat(pctMatch[1]) * 10;

  const colwidth = $(el).attr("colwidth") || $(el).attr("data-colwidth");
  if (colwidth) {
    const firstVal = colwidth.split(",")[0]?.trim();
    if (firstVal && !isNaN(firstVal)) return parseFloat(firstVal);
  }

  const widthAttr = $(el).attr("width");
  if (widthAttr) {
    if (widthAttr.endsWith("%")) return parseFloat(widthAttr) * 10;
    const num = parseFloat(widthAttr);
    if (!isNaN(num)) return num;
  }

  return 0;
}

function getColWidths($, tableEl, colCount) {
  const widths = [];
  const cols = $("col", tableEl).toArray();
  if (cols.length) {
    for (const c of cols) widths.push(extractWidthValue(c, $));
  }
  if (!widths.some((w) => w > 0)) {
    const rows = $("tr", tableEl).toArray();
    for (const row of rows) {
      const rowWidths = $("td, th", row)
        .toArray()
        .map((cell) => extractWidthValue(cell, $));
      if (rowWidths.some((w) => w > 0)) {
        widths.push(...rowWidths);
        break;
      }
    }
  }
  while (widths.length < colCount) widths.push(0);
  return widths.slice(0, colCount);
}

const REF_TABLE_WIDTH_PX = 720;

function tableToOoxml($, tableEl) {
  const rows = $("tr", tableEl).toArray();
  if (rows.length === 0) return "";

  const colCount = Math.max(
    ...rows.map((row) => $("td, th", row).length),
  );

  const colPx = getColWidths($, tableEl, colCount);
  const explicitTableWidth = extractWidthValue(tableEl, $, true);
  const refWidth = explicitTableWidth > 0 ? explicitTableWidth : REF_TABLE_WIDTH_PX;
  const defined = colPx.filter((w) => w > 0);

  let colPct;
  if (defined.length === 0) {
    const eq = Math.round(PCT_FULL / colCount);
    colPct = Array(colCount).fill(eq);
    const drift = PCT_FULL - colPct.reduce((a, b) => a + b, 0);
    colPct[colPct.length - 1] += drift;
  } else if (defined.length === colCount) {
    const sum = colPx.reduce((a, b) => a + b, 0);
    colPct = colPx.map((w) => Math.max(1, Math.round((w / sum) * PCT_FULL)));
    const drift = PCT_FULL - colPct.reduce((a, b) => a + b, 0);
    colPct[colPct.length - 1] += drift;
  } else {
    const definedSum = defined.reduce((a, b) => a + b, 0);
    const unconstrainedCount = colCount - defined.length;
    let unconstrainedWidth;
    if (definedSum < refWidth) {
      unconstrainedWidth = (refWidth - definedSum) / unconstrainedCount;
    } else {
      unconstrainedWidth = Math.max(80, definedSum / defined.length);
    }
    const weights = colPx.map((w) => (w > 0 ? w : unconstrainedWidth));
    const weightSum = weights.reduce((a, b) => a + b, 0);
    colPct = weights.map((w) => Math.max(1, Math.round((w / weightSum) * PCT_FULL)));
    const drift = PCT_FULL - colPct.reduce((a, b) => a + b, 0);
    colPct[colPct.length - 1] += drift;
  }

  const gridCols = colPct
    .map((p) => `<w:gridCol w:w="${Math.round((p / PCT_FULL) * PAGE_CONTENT_DXA)}"/>`)
    .join("");

  const tblPr = [
    "<w:tblPr>",
    '<w:tblW w:w="5000" w:type="pct"/>',
    "<w:tblCellMar>",
    '<w:top w:w="120" w:type="dxa"/>',
    '<w:left w:w="160" w:type="dxa"/>',
    '<w:bottom w:w="120" w:type="dxa"/>',
    '<w:right w:w="160" w:type="dxa"/>',
    "</w:tblCellMar>",
    "<w:tblBorders>",
    '<w:top w:val="single" w:sz="4" w:color="auto"/>',
    '<w:left w:val="single" w:sz="4" w:color="auto"/>',
    '<w:bottom w:val="single" w:sz="4" w:color="auto"/>',
    '<w:right w:val="single" w:sz="4" w:color="auto"/>',
    '<w:insideH w:val="single" w:sz="4" w:color="auto"/>',
    '<w:insideV w:val="single" w:sz="4" w:color="auto"/>',
    "</w:tblBorders>",
    "</w:tblPr>",
  ].join("");

  const rowsXml = rows
    .map((row) => {
      const cells = $("td, th", row).toArray();
      const cellsXml = cells
        .map((cell, cellIndex) => {
          const isHeader = cell.name?.toLowerCase() === "th";
          const content = cellContentToOoxml($, cell, isHeader);
          const w = colPct[cellIndex] ?? Math.round(PCT_FULL / cells.length);
          return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="pct"/></w:tcPr>${content}</w:tc>`;
        })
        .join("");
      return `<w:tr>${cellsXml}</w:tr>`;
    })
    .join("");

  return `<w:tbl>${tblPr}<w:tblGrid>${gridCols}</w:tblGrid>${rowsXml}</w:tbl>`;
}

function cellContentToOoxml($, cell, isHeader) {
  const children = $(cell).children().toArray();
  const hasBlocks = children.some((el) =>
    ["p", "ul", "ol", "h1", "h2", "h3", "h4"].includes(
      el.name?.toLowerCase(),
    ),
  );

  if (!hasBlocks) {
    const runs = inlineNodesToOoxml($, cell, isHeader ? "<w:b/>" : "").join("");
    return runs ? `<w:p>${runs}</w:p>` : "<w:p/>";
  }

  const render = (xml) => (isHeader ? boldParagraph(xml) : xml);
  const xmlParts = children
    .map((el) => {
      const tag = el.name?.toLowerCase();
      if (tag === "p") {
        return render(paragraphToOoxml($, el, null, headerParagraphProperties(isHeader)));
      }
      if (tag === "ul") {
        return $("li", el)
          .map((_, li) => render(paragraphToOoxml($, li, "ListBullet")))
          .get()
          .join("");
      }
      if (tag === "ol") {
        return $("li", el)
          .map((i, li) => render(paragraphToOoxml($, li, `ListNumber`)))
          .get()
          .join("");
      }
      const text = $(el).text().trim();
      return text
        ? `<w:p><w:r>${isHeader ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${escXml(
            text,
          )}</w:t></w:r></w:p>`
        : "";
    })
    .filter(Boolean)
    .join("");

  return xmlParts || "<w:p/>";
}

function boldParagraph(paragraphXml) {
  if (paragraphXml.includes("<w:b/>")) return paragraphXml;

  const runMatch = paragraphXml.match(/<w:r\b[^>]*>/);
  if (!runMatch) return paragraphXml;

  const openTag = runMatch[0];
  let nextRuns = paragraphXml.slice(runMatch.index + openTag.length);
  const rPrMatch = nextRuns.match(/^<w:rPr>([\s\S]*?)<\/w:rPr>/);
  if (rPrMatch) {
    const merged = `<w:rPr>${rPrMatch[1]}<w:b/></w:rPr>`;
    return (
      paragraphXml.slice(0, runMatch.index) +
      openTag +
      merged +
      nextRuns.slice(rPrMatch[0].length)
    );
  }
  return (
    paragraphXml.slice(0, runMatch.index) +
    openTag +
    "<w:rPr><w:b/></w:rPr>" +
    nextRuns
  );
}

function headerParagraphProperties(isHeader) {
  return isHeader ? "<w:pPr/>" : null;
}

module.exports = { tableToOoxml };
