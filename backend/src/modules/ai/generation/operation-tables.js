"use strict";

const { randomUUID } = require("node:crypto");
const { tableGrid, setAttribute, cloneNode, render } = require("./operation-document");
const { applyTextOperation, setChildren } = require("./operation-text");

function removeNode(node) {
  const parent = node.parentNode;
  const index = parent?.childNodes.indexOf(node);
  if (index === undefined || index < 0) throw new Error("The selected table node no longer exists.");
  parent.childNodes.splice(index, 1);
}
function insertBefore(parent, node, anchor) {
  const index = anchor ? parent.childNodes.indexOf(anchor) : parent.childNodes.length;
  if (index < 0) throw new Error("The table insertion anchor changed.");
  parent.childNodes.splice(index, 0, node);
  node.parentNode = parent;
}
function cellWithValue(template, value) {
  const cell = cloneNode(template);
  setAttribute(cell, "colspan", 1);
  setAttribute(cell, "rowspan", 1);
  applyTextOperation({ node: cell, kind: "embedded_cell" }, { kind: "replace_text", findText: null }, value);
  return cell;
}
function cellsOf(row) { return row.childNodes.filter(node => ["td", "th"].includes(node.nodeName)); }
function assertValues(values, count, width) {
  if (!Array.isArray(values) || values.length !== count || values.some(row => !Array.isArray(row) || row.length !== width || row.some(value => typeof value !== "string"))) throw new Error("Return the requested table values with one string for each logical cell.");
}

function applyTableOperation(table, operation, value, targets) {
  const state = tableGrid(table.node);
  const selected = operation.selectionIds.map(id => targets.get(id));
  const anchor = operation.anchorId && targets.get(operation.anchorId);
  const tableOf = target => target?.table === table;
  if (selected.some(target => !tableOf(target)) || anchor && !tableOf(anchor)) throw new Error("Table selections and insertion anchors must belong to the selected table.");
  const rows = state.rows;
  table.columnOrder ??= Array.from({ length: state.width }, (_, index) => [...targets.values()].find(target => target.kind === "embedded_column" && target.table === table && target.index === index)?.id);
  if (operation.kind === "insert_rows") {
    if (anchor && (anchor.kind !== "embedded_row" || !rows.includes(anchor.node))) throw new Error("Choose an existing row as the insertion anchor.");
    const index = anchor ? rows.indexOf(anchor.node) + (operation.position === "after" ? 1 : 0) : rows.length;
    if (index < 0) throw new Error("The selected row anchor no longer exists.");
    assertValues(value, operation.count, state.width);
    const crossing = state.cells.filter(cell => cell.row < index && cell.row + cell.rowspan > index);
    for (const cell of crossing) setAttribute(cell.node, "rowspan", cell.rowspan + operation.count);
    const template = anchor?.node ?? rows.at(-1);
    const templateIndex = rows.indexOf(template);
    const parent = (rows[index] ?? rows.at(-1)).parentNode;
    for (const values of value) {
      const row = cloneNode(template);
      row.childNodes = [];
      for (let column = 0; column < state.width; column++) {
        if (crossing.some(cell => column >= cell.column && column < cell.column + cell.colspan)) {
          if (values[column]) throw new Error("New values cannot overwrite a merged cell crossing the insertion row.");
          continue;
        }
        const cell = cellWithValue(state.grid[templateIndex][column].node, values[column]);
        insertBefore(row, cell, null);
      }
      insertBefore(parent, row, rows[index]);
    }
  } else if (operation.kind === "delete_rows" || operation.kind === "move_rows") {
    if (!selected.length || selected.some(target => target.kind !== "embedded_row" || !rows.includes(target.node))) throw new Error("Select existing table rows.");
    const indexes = selected.map(target => rows.indexOf(target.node));
    if (indexes.length >= rows.length && operation.kind === "delete_rows") throw new Error("A table must retain at least one row.");
    const chosen = new Set(indexes);
    for (const cell of state.cells) {
      const covered = Array.from({ length: cell.rowspan }, (_, index) => cell.row + index);
      const affected = covered.filter(index => chosen.has(index));
      if (!affected.length) continue;
      if (operation.kind === "move_rows" && affected.length !== covered.length || chosen.has(cell.row) && affected.length !== covered.length) throw new Error("Split merged cells crossing the selected row boundary before removing or moving those rows.");
      if (!chosen.has(cell.row)) setAttribute(cell.node, "rowspan", cell.rowspan - affected.length);
    }
    if (operation.kind === "delete_rows") selected.forEach(target => removeNode(target.node));
    else {
      if (anchor && (anchor.kind !== "embedded_row" || !rows.includes(anchor.node) || selected.includes(anchor))) throw new Error("Choose an existing destination row outside the moved rows.");
      const destination = anchor ? rows.indexOf(anchor.node) + (operation.position === "after" ? 1 : 0) : rows.length;
      if (state.cells.some(cell => cell.row < destination && cell.row + cell.rowspan > destination)) throw new Error("Split merged cells crossing the row destination before moving rows there.");
      const moving = rows.filter((_, index) => chosen.has(index));
      const following = rows.slice(destination).find(row => !moving.includes(row));
      const parent = (following ?? anchor?.node ?? rows.at(-1)).parentNode;
      moving.forEach(removeNode);
      moving.forEach(row => insertBefore(parent, row, following));
    }
  } else if (["insert_columns", "delete_columns", "move_columns"].includes(operation.kind)) {
    const selectedColumns = selected.map(target => table.columnOrder.indexOf(target.id));
    if (selected.some(target => target.kind !== "embedded_column") || selectedColumns.some(index => index < 0)) throw new Error("Select existing table columns.");
    const anchorIndex = anchor ? table.columnOrder.indexOf(anchor.id) : state.width;
    if (anchor && (anchor.kind !== "embedded_column" || anchorIndex < 0)) throw new Error("Choose an existing column as the destination.");
    const destination = anchor ? anchorIndex + (operation.position === "after" ? 1 : 0) : state.width;
    const colgroups = table.node.childNodes.filter(node => node.nodeName === "colgroup");
    if (colgroups.length > 1) throw new Error("Combine separate column groups before changing table columns.");
    const columnNodes = colgroups.flatMap(group => group.childNodes.filter(node => node.nodeName === "col"));
    if (columnNodes.length && (columnNodes.length !== state.width || columnNodes.some(node => Number(node.attrs.find(attr => attr.name === "span")?.value ?? 1) !== 1))) throw new Error("Expand grouped column definitions before changing these columns.");
    if (operation.kind === "insert_columns") {
      assertValues(value, operation.count, rows.length);
      // A blank value in a grouped header keeps the inserted column in its
      // anchor's group, including insertion at the group's outer boundary.
      const crossing = state.cells.filter(cell => cell.column < destination && cell.column + cell.colspan > destination
        || anchor && cell.colspan > 1 && anchorIndex >= cell.column && anchorIndex < cell.column + cell.colspan
          && (destination === cell.column || destination === cell.column + cell.colspan)
          && value.every(column => column.slice(cell.row, cell.row + cell.rowspan).every(text => !text)));
      crossing.forEach(cell => setAttribute(cell.node, "colspan", cell.colspan + operation.count));
      rows.forEach((row, rowIndex) => {
        const cover = crossing.find(cell => rowIndex >= cell.row && rowIndex < cell.row + cell.rowspan);
        if (cover) {
          if (value.some(column => column[rowIndex])) throw new Error("New values cannot overwrite an expanded merged header.");
          return;
        }
        const next = state.cells.find(cell => cell.row === rowIndex && cell.column >= destination)?.node;
        const template = state.grid[rowIndex][Math.min(destination, state.width - 1)].node;
        value.forEach(column => insertBefore(row, cellWithValue(template, column[rowIndex]), next));
      });
      if (columnNodes.length) value.forEach(() => insertBefore(columnNodes[0].parentNode, cloneNode(columnNodes[Math.min(destination, state.width - 1)]), columnNodes[destination]));
      table.columnOrder.splice(destination, 0, ...value.map(() => randomUUID()));
    } else if (operation.kind === "delete_columns") {
      if (!selectedColumns.length || selectedColumns.length >= state.width) throw new Error("Select columns to remove while retaining at least one column.");
      for (const cell of state.cells) {
        const removed = selectedColumns.filter(index => index >= cell.column && index < cell.column + cell.colspan).length;
        if (removed === cell.colspan) removeNode(cell.node);
        else if (removed) setAttribute(cell.node, "colspan", cell.colspan - removed);
      }
      columnNodes.filter((_, index) => selectedColumns.includes(index)).forEach(removeNode);
      table.columnOrder = table.columnOrder.filter((_, index) => !selectedColumns.includes(index));
    } else {
      if (!selectedColumns.length || anchor && selected.includes(anchor)) throw new Error("Choose columns and a separate destination column.");
      const original = Array.from({ length: state.width }, (_, index) => index);
      const order = original.filter(index => !selectedColumns.includes(index));
      const beforeCount = original.slice(0, destination).filter(index => !selectedColumns.includes(index)).length;
      order.splice(beforeCount, 0, ...original.filter(index => selectedColumns.includes(index)));
      for (const cell of state.cells) {
        const positions = Array.from({ length: cell.colspan }, (_, index) => order.indexOf(cell.column + index)).sort((a,b) => a-b);
        if (positions.at(-1) - positions[0] + 1 !== positions.length) throw new Error("Split merged cells that would become nonrectangular before moving these columns.");
      }
      for (const row of rows) {
        const cells = state.cells.filter(cell => cell.node.parentNode === row).sort((a,b) => Math.min(...Array.from({ length:a.colspan },(_,i)=>order.indexOf(a.column+i))) - Math.min(...Array.from({ length:b.colspan },(_,i)=>order.indexOf(b.column+i))));
        let index = 0;
        row.childNodes = row.childNodes.map(node => ["td","th"].includes(node.nodeName) ? cells[index++].node : node);
      }
      if (columnNodes.length) {
        const group = columnNodes[0].parentNode;
        columnNodes.forEach(removeNode);
        order.forEach(index => insertBefore(group, columnNodes[index], null));
      }
      table.columnOrder = order.map(index => table.columnOrder[index]);
    }
  } else if (operation.kind === "merge_cells") {
    if (selected.length < 2 || selected.some(target => target.kind !== "embedded_cell")) throw new Error("Select at least two cells from the same table to merge.");
    const cells = selected.map(target => state.cells.find(cell => cell.node === target.node));
    if (cells.some(cell => !cell)) throw new Error("One of the selected cells no longer exists.");
    const top = Math.min(...cells.map(cell=>cell.row)), bottom = Math.max(...cells.map(cell=>cell.row+cell.rowspan));
    const left = Math.min(...cells.map(cell=>cell.column)), right = Math.max(...cells.map(cell=>cell.column+cell.colspan));
    for (let row=top;row<bottom;row++) for(let column=left;column<right;column++) if(!cells.includes(state.grid[row][column])) throw new Error("Merged cells must form a complete rectangle; include every cell in that rectangle.");
    const first = state.grid[top][left];
    const html = [...cells].sort((a,b)=>a.row-b.row||a.column-b.column).map(cell => {
      const inner = cell.node.childNodes.map(render).join("");
      return cell.node.childNodes.some(child=>child.tagName) ? inner : `<p>${inner}</p>`;
    }).join("");
    setChildren(first.node, html);
    setAttribute(first.node,"rowspan",bottom-top);setAttribute(first.node,"colspan",right-left);
    cells.filter(cell=>cell!==first).forEach(cell=>removeNode(cell.node));
  } else if (operation.kind === "split_cell") {
    const target = targets.get(operation.targetId);
    const cell = state.cells.find(cell=>cell.node===target?.node);
    if (!cell || cell.rowspan===1&&cell.colspan===1) throw new Error("Select a merged cell to split.");
    setAttribute(cell.node,"rowspan",1);setAttribute(cell.node,"colspan",1);
    for (let row=cell.row;row<cell.row+cell.rowspan;row++) for(let column=cell.column;column<cell.column+cell.colspan;column++) {
      if(row===cell.row&&column===cell.column)continue;
      const created=cloneNode(cell.node);setChildren(created,"");
      const next=state.cells.find(entry=>entry.row===row&&entry.column>column)?.node;
      insertBefore(rows[row],created,next);
    }
  } else throw new Error("Unsupported embedded-table operation.");
  tableGrid(table.node);
}

module.exports = { applyTableOperation, cellsOf };
