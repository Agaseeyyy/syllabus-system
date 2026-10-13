const AdmZip = require("adm-zip");
const { XMLParser, XMLBuilder } = require("fast-xml-parser");

const WORD_NAMESPACE = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const XML_OPTIONS = { preserveOrder: true, ignoreAttributes: false, trimValues: false,
  processEntities: false, commentPropName: "#comment", suppressEmptyNode: true };
const EDGES = ["top", "left", "bottom", "right"];

function wordPrefix(tree) {
  for (const node of tree) {
    for (const [name, value] of Object.entries(node[":@"] ?? {})) {
      if (name.startsWith("@_xmlns:") && value === WORD_NAMESPACE) return name.slice(8);
    }
  }
  return null;
}

function child(node, name) { return node?.find(entry => Object.hasOwn(entry, name)); }
function attributes(node) {
  return Object.fromEntries(Object.entries(node?.[":@"] ?? {}).map(([key, value]) => [key.slice(key.indexOf(":") + 1), value]));
}
function borders(props, prefix, name) {
  const entries = child(props, `${prefix}:${name}`)?.[`${prefix}:${name}`] ?? [];
  return Object.fromEntries(entries.filter(entry => !Object.hasOwn(entry, "#text"))
    .map(entry => [Object.keys(entry).find(key => key !== ":@")?.split(":").pop(), attributes(entry)]));
}
function visible(border) { return border?.val && !["none", "nil"].includes(border.val) && Number(border.sz ?? 4) > 0; }

function normalizeTable(table, prefix) {
  const contents = table[`${prefix}:tbl`];
  const props = child(contents, `${prefix}:tblPr`)?.[`${prefix}:tblPr`] ?? [];
  const directTableBorders = borders(props, prefix, "tblBorders");
  const rows = contents.filter(node => Object.hasOwn(node, `${prefix}:tr`));
  const grid = child(contents, `${prefix}:tblGrid`)?.[`${prefix}:tblGrid`] ?? [];
  const cellsByRow = rows.map(row => {
    let column = Number(attributes(child(child(row[`${prefix}:tr`], `${prefix}:trPr`)?.[`${prefix}:trPr`], `${prefix}:gridBefore`)).val ?? 0);
    return row[`${prefix}:tr`].filter(node => Object.hasOwn(node, `${prefix}:tc`)).map(cell => {
      const cellProps = child(cell[`${prefix}:tc`], `${prefix}:tcPr`)?.[`${prefix}:tcPr`] ?? [];
      const span = Math.max(1, Number(attributes(child(cellProps, `${prefix}:gridSpan`)).val ?? 1));
      const item = { cell, props: cellProps, column, span };
      column += span;
      return item;
    });
  });
  const columnCount = grid.filter(node => Object.hasOwn(node, `${prefix}:gridCol`)).length ||
    Math.max(0, ...cellsByRow.flatMap(cells => cells.map(cell => cell.column + cell.span)));
  let changed = false;
  rows.forEach((row, rowIndex) => {
    const rowProps = child(row[`${prefix}:tr`], `${prefix}:tblPrEx`)?.[`${prefix}:tblPrEx`] ?? [];
    const spacing = child(rowProps, `${prefix}:tblCellSpacing`) ?? child(props, `${prefix}:tblCellSpacing`);
    // Spaced cells deliberately show independent borders rather than collapsed grid edges.
    if (Number(attributes(spacing).w ?? 0) > 0) return;
    const rowBorders = borders(rowProps, prefix, "tblBorders");
    for (const [cellIndex, item] of cellsByRow[rowIndex].entries()) {
      const { column, span } = item;
      const directCellBorders = borders(item.props, prefix, "tcBorders");
      for (const edge of EDGES) {
        // Keep logical start/end borders authoritative for bidirectional documents.
        if ((edge === "left" || edge === "right") &&
          [directCellBorders, rowBorders, directTableBorders]
            .some(value => value.start || value.end)) continue;
        const direct = directCellBorders[edge];
        if (direct?.val !== "none") continue;
        const gridEdge = edge === "top" ? (rowIndex === 0 ? "top" : "insideH") :
          edge === "bottom" ? (rowIndex === rows.length - 1 ? "bottom" : "insideH") :
            edge === "left" ? (column === 0 ? "left" : "insideV") :
              (column + span === columnCount ? "right" : "insideV");
        const explicitGrid = rowBorders[gridEdge] ?? directTableBorders[gridEdge];
        const inherited = explicitGrid;
        if (!visible(inherited)) continue;
        const merge = child(item.props, `${prefix}:vMerge`);
        const next = cellsByRow[rowIndex + 1]?.find(nextCell => nextCell.column === column && nextCell.span === span);
        const nextMerge = child(next?.props, `${prefix}:vMerge`);
        const horizontalMerge = child(item.props, `${prefix}:hMerge`);
        const nextHorizontalMerge = child(cellsByRow[rowIndex][cellIndex + 1]?.props, `${prefix}:hMerge`);
        const mergedInternal = edge === "top" && merge && attributes(merge).val !== "restart" ||
          edge === "bottom" && merge && nextMerge && attributes(nextMerge).val !== "restart" ||
          edge === "left" && horizontalMerge && attributes(horizontalMerge).val !== "restart" ||
          edge === "right" && horizontalMerge && nextHorizontalMerge && attributes(nextHorizontalMerge).val !== "restart";
        const effective = mergedInternal ? { val: "nil" } : inherited;
        if (direct && direct.val === effective.val && direct.sz === effective.sz) continue;
        const cellBorders = child(item.props, `${prefix}:tcBorders`);
        const entries = cellBorders[`${prefix}:tcBorders`];
        const replacement = { [`${prefix}:${edge}`]: [], ":@": Object.fromEntries(Object.entries(effective).map(([name, value]) => [`@_${prefix}:${name}`, value])) };
        const position = entries.findIndex(node => Object.hasOwn(node, `${prefix}:${edge}`));
        entries[position] = replacement;
        changed = true;
      }
    }
  });
  return changed;
}

// Word and ONLYOFFICE differ on legacy `none` cell overrides under an explicit
// visible table grid. Builder ToJSON collapses both `nil` and `none` to `none`,
// so this narrow processing-copy correction must inspect the original XML.
// Preserve `nil`, absent cell borders, and style-only tables; leave inheritance
// to the document engine. No section names or authored text are read.
function normalizeDocxTableBorders(buffer) {
  const zip = new AdmZip(buffer);
  let changed = false;
  for (const entry of zip.getEntries()) {
    if (!entry.entryName.startsWith("word/") || !entry.entryName.endsWith(".xml") || entry.entryName === "word/styles.xml") continue;
    const xml = entry.getData().toString("utf8");
    const tree = new XMLParser(XML_OPTIONS).parse(xml);
    const prefix = wordPrefix(tree);
    if (!prefix) continue;
    let partChanged = false;
    function visit(nodes) {
      for (const node of nodes) {
        if (Object.hasOwn(node, `${prefix}:tbl`)) partChanged = normalizeTable(node, prefix) || partChanged;
        for (const [name, children] of Object.entries(node)) if (name !== ":@" && Array.isArray(children)) visit(children);
      }
    }
    visit(tree);
    if (partChanged) { zip.updateFile(entry.entryName, Buffer.from(new XMLBuilder(XML_OPTIONS).build(tree))); changed = true; }
  }
  return changed ? zip.toBuffer() : buffer;
}

module.exports = { normalizeDocxTableBorders };
