"use strict";

const parse5 = require("parse5");

function descendants(node, tag) {
  return [node.nodeName === tag ? node : null, ...(node.childNodes ?? []).flatMap(child => descendants(child, tag))].filter(Boolean);
}

function textOf(node) {
  return node.nodeName === "#text" ? node.value : (node.childNodes ?? []).map(textOf).join("");
}

function cellsOf(row) {
  return row.childNodes.filter(node => node.nodeName === "td" || node.nodeName === "th");
}

function rubricTables(html) {
  return descendants(parse5.parseFragment(html, { sourceCodeLocationInfo: true }), "table");
}

function rubricCatalogue(html) {
  return rubricTables(html).map((table, tableIndex) => ({ tableIndex,
    rows: descendants(table, "tr").map((row, rowIndex) => ({ rowIndex,
      cells: cellsOf(row).map(cell => ({ text: textOf(cell), attrs: cell.attrs })),
    })),
  }));
}

function inspectRubricTarget(html, target) {
  const table = rubricTables(html)[target.tableIndex];
  if (!table) throw new Error("The selected rubric table does not exist.");
  const rows = descendants(table, "tr");
  const header = rows[target.headerRowIndex];
  const criteria = target.criterionRowIndices.map(index => rows[index]);
  if (!header || !criteria.length || criteria.some(row => !row || row === header)) throw new Error("Identify the rating header and criterion rows of the selected rubric.");
  if (new Set(target.criterionRowIndices).size !== criteria.length) throw new Error("Criterion row addresses must be unique.");
  const width = cellsOf(criteria[0]).length;
  const hasSpan = cell => cell.attrs.some(attr => ["rowspan", "colspan"].includes(attr.name) && Number(attr.value) !== 1);
  if (width < 2 || criteria.some(row => cellsOf(row).length !== width || cellsOf(row).some(hasSpan))) throw new Error("Criterion rows must have one criterion cell and one unmerged cell per rating.");
  const headerCells = cellsOf(header);
  const levelCells = headerCells.length === width ? headerCells.slice(1) : headerCells;
  if (levelCells.length !== width - 1 || levelCells.some(hasSpan)) throw new Error("The selected rating header does not align with the criterion rows.");
  const levelNames = levelCells.map(cell => textOf(cell).trim());
  const criterionNames = criteria.map(row => textOf(cellsOf(row)[0]).trim());
  if (levelNames.some(name => !name) || new Set(levelNames).size !== levelNames.length || criterionNames.some(name => !name) || new Set(criterionNames).size !== criterionNames.length) throw new Error("Rubric rating and criterion labels must be non-empty and unique within the selected table.");
  return { table, rows, header, criteria, width, levelNames, criterionNames };
}

function escaped(text) {
  return String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function cloneCell(html, cell, text) {
  const loc = cell.sourceCodeLocation;
  if (!loc?.endTag) throw new Error("The rubric cell has no original closing tag.");
  let result = html.slice(loc.startOffset, loc.endOffset);
  const texts = descendants(cell, "#text").filter(node => node.sourceCodeLocation);
  if (!texts.length) {
    const offset = loc.endTag.startOffset - loc.startOffset;
    return result.slice(0, offset) + escaped(text) + result.slice(offset);
  }
  const first = texts.find(node => node.value.trim()) ?? texts[0];
  for (const node of texts.reverse()) {
    const start = node.sourceCodeLocation.startOffset - loc.startOffset;
    const end = node.sourceCodeLocation.endOffset - loc.startOffset;
    result = result.slice(0, start) + (node === first ? escaped(text) : "") + result.slice(end);
  }
  return result;
}

function applyRubricStructureEdit(html, authorization, changes) {
  const target = inspectRubricTarget(html, authorization);
  const splices = [];
  if (authorization.mode === "html_append_criteria") {
    if (!Array.isArray(changes.criteria) || changes.criteria.length < authorization.minimumAdditions) throw new Error("Return the requested new rubric criteria.");
    const template = target.criteria.at(-1);
    const cells = cellsOf(template);
    const rowLoc = template.sourceCodeLocation;
    const inserted = changes.criteria.map(criterion => {
      if (target.criterionNames.includes(criterion.criterionName)) throw new Error("A new criterion duplicates an existing criterion.");
      const values = [criterion.criterionName, ...target.levelNames.map(name => criterion.descriptors[name])];
      if (values.some(value => typeof value !== "string" || !value.trim())) throw new Error("Every new rubric rating needs a descriptor.");
      let row = html.slice(rowLoc.startOffset, rowLoc.endOffset);
      for (let index = cells.length - 1; index >= 0; index--) {
        const loc = cells[index].sourceCodeLocation;
        row = row.slice(0, loc.startOffset - rowLoc.startOffset) + cloneCell(html, cells[index], values[index]) + row.slice(loc.endOffset - rowLoc.startOffset);
      }
      return row;
    }).join("");
    splices.push({ start: rowLoc.endOffset, end: rowLoc.endOffset, content: inserted });
  } else if (authorization.mode === "html_append_levels") {
    if (!Array.isArray(changes.levels) || changes.levels.length < authorization.minimumAdditions) throw new Error("Return the requested new rating levels.");
    const added = changes.levels.length;
    for (const level of changes.levels) {
      if (target.levelNames.includes(level.levelName)) throw new Error("A new rating level duplicates an existing level.");
      for (const name of target.criterionNames) if (typeof level.levelDescriptors[name] !== "string" || !level.levelDescriptors[name].trim()) throw new Error("Every criterion needs a descriptor for the new rating.");
    }
    for (const row of target.rows) {
      const cells = cellsOf(row);
      const loc = row.sourceCodeLocation;
      if (!loc?.endTag) throw new Error("The rubric row has no original closing tag.");
      if (row === target.header || cells.length === target.width) {
        const criterionIndex = target.criteria.indexOf(row);
        const content = changes.levels.map(level => cloneCell(html, cells.at(-1), row === target.header ? level.levelName : criterionIndex >= 0 ? level.levelDescriptors[target.criterionNames[criterionIndex]] : "")).join("");
        splices.push({ start: loc.endTag.startOffset, end: loc.endTag.startOffset, content });
      } else {
        // A grouped rating header expands only its existing spanning cell.
        const grouped = cells.filter(cell => cell.attrs.some(attr => attr.name === "colspan" && Number(attr.value) === target.width - 1));
        if (grouped.length !== 1) throw new Error("The merged rubric header cannot be expanded without an explicit mapping.");
        const cell = grouped[0];
        const attr = cell.sourceCodeLocation.attrs.colspan;
        splices.push({ start: attr.startOffset, end: attr.endOffset, content: `colspan="${target.width - 1 + added}"` });
      }
    }
    for (const colgroup of descendants(target.table, "colgroup")) {
      const cols = descendants(colgroup, "col");
      if (cols.length !== target.width || !colgroup.sourceCodeLocation?.endTag) throw new Error("Rubric column widths cannot be extended safely.");
      const loc = cols.at(-1).sourceCodeLocation;
      const offset = colgroup.sourceCodeLocation.endTag.startOffset;
      splices.push({ start: offset, end: offset, content: html.slice(loc.startOffset, loc.endOffset).repeat(added) });
    }
  } else throw new Error("Unknown structural rubric operation.");
  let result = html;
  for (const splice of splices.sort((a, b) => b.start - a.start)) result = result.slice(0, splice.start) + splice.content + result.slice(splice.end);
  return result;
}

module.exports = { rubricCatalogue, inspectRubricTarget, applyRubricStructureEdit };
