const { escXml } = require("./xml-escape");
const { inlineNodesToOoxml } = require("./inline-renderer");
const { paragraphToOoxml } = require("./paragraph-renderer");

const DEFAULT_CELL_WIDTH = 2200;

function tableToOoxml($, tableEl) {
  const rows = $("tr", tableEl).toArray();
  if (rows.length === 0) return "";

  const colCount = Math.max(
    ...rows.map((row) => $("td, th", row).length),
  );
  const gridCols = Array.from(
    { length: colCount },
    () => `<w:gridCol w:w="${DEFAULT_CELL_WIDTH}"/>`,
  ).join("");

  const tblPr = [
    "<w:tblPr>",
    '<w:tblW w:w="0" w:type="auto"/>',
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
        .map((cell) => {
          const isHeader = cell.name?.toLowerCase() === "th";
          const content = cellContentToOoxml($, cell, isHeader);
          return `<w:tc><w:tcPr><w:tcW w:w="${DEFAULT_CELL_WIDTH}" w:type="dxa"/></w:tcPr>${content}</w:tc>`;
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
    const runs = inlineNodesToOoxml($, cell).join("");
    return `<w:p>${headerRunProperties(isHeader)}${runs}</w:p>`;
  }

  return children
    .map((el) => {
      const tag = el.name?.toLowerCase();
      if (tag === "p") {
        return paragraphToOoxml($, el, null, headerParagraphProperties(isHeader));
      }
      if (tag === "ul") {
        return $("li", el)
          .map((_, li) => paragraphToOoxml($, li, "ListBullet"))
          .get()
          .join("");
      }
      if (tag === "ol") {
        return $("li", el)
          .map((i, li) => paragraphToOoxml($, li, `ListNumber`))
          .get()
          .join("");
      }
      const text = $(el).text().trim();
      return text
        ? `<w:p>${headerRunProperties(isHeader)}<w:r><w:t>${escXml(
            text,
          )}</w:t></w:r></w:p>`
        : "";
    })
    .join("");
}

function headerRunProperties(isHeader) {
  return isHeader ? "<w:rPr><w:b/></w:rPr>" : "";
}

function headerParagraphProperties(isHeader) {
  return isHeader ? "<w:pPr/>" : null;
}

module.exports = { tableToOoxml };
