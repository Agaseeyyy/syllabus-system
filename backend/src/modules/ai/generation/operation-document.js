"use strict";

const { createHash } = require("node:crypto");
const parse5 = require("parse5");
const { isAiEditableTemplateField, getGradingColumnRole, formatGradingCriteria } = require("@syllabus-system/shared");
const { buildManagedManifest } = require("./request-entities");

const TEXT_ACTIONS = ["replace_text", "insert_text", "delete_text", "format_text", "set_list"];
const ROW_ACTIONS = ["insert_rows", "delete_rows", "move_rows"];
const COLUMN_ACTIONS = ["insert_columns", "delete_columns", "move_columns"];
const idFor = (...parts) => `target_${createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32)}`;
const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function parse(html) {
  const root = parse5.parseFragment(html, { sourceCodeLocationInfo: true });
  function visit(node) {
    node._source = html;
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(root);
  return root;
}

function render(node) {
  if (node._replacement !== undefined) return node._replacement;
  const location = node.sourceCodeLocation;
  if (node.nodeName === "#text" || node.nodeName === "#comment") {
    return location ? node._source.slice(location.startOffset, location.endOffset) : parse5.serializeOuter(node);
  }
  const children = node._innerHtml ?? (node.childNodes ?? []).map(render).join("");
  if (!location?.startTag) return children;
  let open = node._source.slice(location.startTag.startOffset, location.startTag.endOffset);
  const updates = [...(node._attributeUpdates ?? new Map())].map(([name, value]) => ({ name, value, location: location.attrs?.[name] }));
  for (const update of updates.filter(update => update.location).sort((a, b) => b.location.startOffset - a.location.startOffset)) {
    const start = update.location.startOffset - location.startTag.startOffset;
    const end = update.location.endOffset - location.startTag.startOffset;
    open = open.slice(0, start) + `${update.name}="${escape(update.value)}"` + open.slice(end);
  }
  const added = updates.filter(update => !update.location).map(update => ` ${update.name}="${escape(update.value)}"`).join("");
  if (added) open = open.slice(0, -1) + added + ">";
  if (node._tagNameOverride) open = `<${node._tagNameOverride}${open.slice(node.tagName.length + 1)}`;
  const close = location.endTag ? node._tagNameOverride ? `</${node._tagNameOverride}>` : node._source.slice(location.endTag.startOffset, location.endTag.endOffset) : "";
  return open + children + close;
}

function textOf(node) {
  if (node._innerHtml !== undefined) return textOf(parse(node._innerHtml));
  return node.nodeName === "#text" ? node.value : (node.childNodes ?? []).map(textOf).join("");
}

function descendants(node, tag) {
  return [node.nodeName === tag ? node : null, ...(node.childNodes ?? []).flatMap(child => descendants(child, tag))].filter(Boolean);
}

function assertValidDocumentStructure(node) {
  const children = node.childNodes ?? [];
  const tag = node._tagNameOverride ?? node.nodeName;
  if (["ul", "ol"].includes(tag) && children.some(child => (child._tagNameOverride ?? child.nodeName) !== "li" && child.nodeName !== "#comment" && (child.nodeName !== "#text" || child.value.trim()))) {
    throw new Error("A list must contain list items, not paragraphs or unwrapped text. Edit its individual items or convert its structure explicitly.");
  }
  if (tag === "li" && !["ul", "ol", "menu"].includes(node.parentNode?._tagNameOverride ?? node.parentNode?.nodeName)) throw new Error("A list item must remain inside its list.");
  if (tag === "p" && children.some(child => ["p", "div", "ul", "ol", "table", "blockquote", "section", "h1", "h2", "h3", "h4", "h5", "h6"].includes(child._tagNameOverride ?? child.nodeName))) throw new Error("Paragraphs cannot contain other document blocks.");
  for (const child of children) assertValidDocumentStructure(child);
}

function tableRows(table) {
  return descendants(table, "tr").filter(row => {
    let parent = row.parentNode;
    while (parent && parent.nodeName !== "table") parent = parent.parentNode;
    return parent === table;
  });
}

function tableGrid(table) {
  const rows = tableRows(table);
  const grid = [];
  const cells = [];
  rows.forEach((row, rowIndex) => {
    grid[rowIndex] ??= [];
    let column = 0;
    for (const node of row.childNodes.filter(node => ["td", "th"].includes(node.nodeName))) {
      while (grid[rowIndex][column]) column++;
      const span = name => Number(node.attrs.find(attr => attr.name === name)?.value ?? 1);
      const colspan = span("colspan");
      const rowspan = span("rowspan");
      if (![colspan, rowspan].every(value => Number.isInteger(value) && value > 0 && value <= 1000)) throw new Error("The table has an invalid cell span.");
      if (rowIndex + rowspan > rows.length) throw new Error("A merged cell extends beyond its table.");
      const cell = { node, row: rowIndex, column, colspan, rowspan };
      cells.push(cell);
      for (let r = rowIndex; r < rowIndex + rowspan; r++) {
        grid[r] ??= [];
        for (let c = column; c < column + colspan; c++) {
          if (grid[r][c]) throw new Error("The table has overlapping merged cells.");
          grid[r][c] = cell;
        }
      }
      column += colspan;
    }
  });
  const width = Math.max(0, ...grid.map(row => row.length));
  if (grid.some(row => row.length !== width || Array.from({ length: width }, (_, index) => row[index]).some(cell => !cell))) throw new Error("The table has missing or misaligned cells.");
  return { rows, grid, cells, width };
}

function setAttribute(node, name, value) {
  const attr = node.attrs.find(attr => attr.name === name);
  if (attr) attr.value = String(value);
  else node.attrs.push({ name, value: String(value) });
  node._attributeUpdates ??= new Map();
  node._attributeUpdates.set(name, String(value));
}

function cloneNode(node) { return parse(render(node)).childNodes.find(child => child.nodeName === node.nodeName); }

function precedingText(node, root) {
  for (let current = node; current !== root && current.parentNode; current = current.parentNode) {
    const siblings = current.parentNode.childNodes;
    for (let index = siblings.indexOf(current) - 1; index >= 0; index--) {
      const sibling = siblings[index];
      if (descendants(sibling, "table").length) continue;
      const text = textOf(sibling).trim();
      if (text) return text.slice(-500);
    }
  }
  return null;
}

function buildOperationDocument({ contents, structure, keys, locked = new Set() }) {
  const next = structuredClone(contents);
  const targets = new Map();
  const containers = [];
  const sections = [];
  // Managed entries stay OUT of the editable catalogue but must be visible to
  // the planner: without them, a fallback run (no strategy) has no vocabulary
  // for program-managed content or course metadata and can route the request to
  // a writable course cell. Derived from the SAME manifest the strategy gate
  // uses, so the two lists cannot drift. Listed even when keys is empty.
  const lockedFields = Object.fromEntries([...locked].map(name => [name, true]));
  const manifest = buildManagedManifest(structure, { lockedFields });
  const managed = [
    ...manifest.program.map(entry => ({ key: entry.key, label: entry.label, role: entry.kind, reason: "program_managed" })),
    ...manifest.readOnlyMetadata.map(entry => ({ key: entry.key, label: entry.label, role: entry.kind, reason: "course_metadata" })),
  ];
  const seenManaged = new Set(managed.map(entry => entry.key));
  for (const entry of [...(structure.variables ?? []), ...(structure.loops ?? [])]) {
    if (!entry?.name || !locked.has(entry.name) || seenManaged.has(entry.name)) continue;
    seenManaged.add(entry.name);
    managed.push({ key: entry.name, label: entry.label ?? entry.name, role: entry.semantic?.role ?? entry.binding ?? null, reason: "locked" });
  }
  // Section keys a plan must never target: every managed key plus the loop
  // prefix of field-level entries ("program_outcomes.program_outcome").
  const managedKeys = [...new Set(managed.flatMap(entry => {
    const prefix = entry.key.includes(".") ? entry.key.split(".")[0] : null;
    return prefix ? [entry.key, prefix] : [entry.key];
  }))];
  const add = (target, publicValue) => { targets.set(target.id, target); target.public = { id: target.id, kind: target.kind, ...publicValue, actions: target.actions }; return target; };
  for (const entry of [...(structure.variables ?? []), ...(structure.loops ?? [])]) {
    if (keys?.length && !keys.includes(entry.name) && !keys.includes(entry.semantic?.id)) continue;
    const key = entry.name;
    const value = next[key];
    if (typeof value !== "string" && !Array.isArray(value)) continue;
    const sectionId = entry.semantic?.id ?? key;
    const editable = !locked.has(key) && !entry.locked && entry.aiConfig?.enabled !== false && (Array.isArray(value) || isAiEditableTemplateField(entry));
    const fields = (entry.fields ?? []).filter(field => isAiEditableTemplateField(field, entry));
    const fieldsByName = new Map(fields.map(field => [field.name, field]));
    const structural = Array.isArray(value) && editable && !["program", "calendar", "course", "grading", "template", "choice"].includes(entry.valueSource) && Object.keys(value[0] ?? {}).every(name => name.startsWith("_") || fieldsByName.has(name));
    const section = add({ id: idFor(sectionId), kind: Array.isArray(value) ? "regular_table" : "text", key, entry, actions: structural ? ROW_ACTIONS : [], value, fields, editable }, { sectionId, label: entry.label ?? key, role: entry.semantic?.role, fixedColumns: Array.isArray(value), rowCount: Array.isArray(value) ? value.length : undefined, fields: fields.map(field => ({ key: field.name, label: field.label, id: field.semantic?.id })) });
    sections.push(section);
    function container(html, row, rowIndex, field) {
      const fieldId = field?.semantic?.id ?? field?.name ?? sectionId;
      const rowId = row?._rowId ?? row?._id ?? (row ? idFor(sectionId, "row", rowIndex) : null);
      const canEdit = editable && (!field || fieldsByName.has(field.name));
      const owner = add({ id: idFor(sectionId, rowId, fieldId), kind: row ? "cell" : "text", key, rowId, rowIndex, field: field?.name, actions: canEdit ? TEXT_ACTIONS : [], editable: canEdit, root: parse(html), html, row }, { label: field?.label ?? entry.label ?? key, rowId, text: descendants(parse(html), "table").length ? "Use the embedded table, cell and surrounding block targets below." : textOf(parse(html)) });
      containers.push(owner);
      if (!row) { section.actions = owner.actions; section.root = owner.root; section.owner = owner; }
      const embedded = descendants(owner.root, "table");
      embedded.forEach((node, tableIndex) => {
        const table = add({ id: idFor(owner.id, "table", tableIndex), kind: "embedded_table", key, owner, node, actions: canEdit ? [...ROW_ACTIONS, ...COLUMN_ACTIONS, "merge_cells", "split_cell"] : [] }, { containerId: owner.id, tableNumber: tableIndex + 1, contextBefore: precedingText(node, owner.root) });
        const grid = tableGrid(node);
        const rows = grid.rows.map((node, index) => add({ id: idFor(table.id, "row", index), kind: "embedded_row", key, table, node, index, actions: [] }, { tableId: table.id, rowNumber: index + 1 }));
        const columns = Array.from({ length: grid.width }, (_, index) => add({ id: idFor(table.id, "column", index), kind: "embedded_column", key, table, index, actions: [] }, { tableId: table.id, columnNumber: index + 1 }));
        const cells = grid.cells.map(cell => add({ id: idFor(table.id, "cell", cell.row, cell.column), kind: "embedded_cell", key, table, owner, ...cell, actions: canEdit ? [...TEXT_ACTIONS, "split_cell"] : [] }, { tableId: table.id, rowId: rows[cell.row].id, columnId: columns[cell.column].id, rowNumber: cell.row + 1, columnNumber: cell.column + 1, rowspan: cell.rowspan, colspan: cell.colspan, text: textOf(cell.node) }));
        table.public.rows = rows.map(row => ({ ...row.public, cells: cells.filter(cell => cell.row === row.index).map(cell => cell.public) }));
        table.public.columns = columns.map(column => column.public);
      });
      let blockIndex = 0;
      for (const node of owner.root.childNodes) {
        if (!["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol"].includes(node.nodeName) || descendants(node, "table").length) continue;
        add({ id: idFor(owner.id, "block", blockIndex++), kind: "block", key, owner, node, actions: canEdit ? TEXT_ACTIONS : [] }, { containerId: owner.id, text: textOf(node) });
      }
      descendants(owner.root, "ul").concat(descendants(owner.root, "ol")).sort((a, b) => a.sourceCodeLocation.startOffset - b.sourceCodeLocation.startOffset).forEach((list, listIndex) => {
        list.childNodes.filter(node => node.nodeName === "li").forEach((node, index) => {
          add({ id: idFor(owner.id, "list_item", listIndex, index), kind: "list_item", key, owner, node, actions: canEdit ? TEXT_ACTIONS : [] },
            { containerId: owner.id, listNumber: listIndex + 1, itemNumber: index + 1, text: textOf(node) });
        });
      });
      return owner;
    }
    if (Array.isArray(value)) {
      section.public.rows = value.map((row, index) => {
        const rowId = row._rowId ?? idFor(sectionId, "row", index);
        const rowTarget = add({ id: rowId, kind: "regular_row", key, section, row, index, actions: [] }, { rowNumber: index + 1 });
        const cells = fields.map(field => container(String(row[field.name] ?? ""), row, index, field));
        return { ...rowTarget.public, cells: cells.map(cell => cell.public) };
      });
    } else container(value);
  }
  function finish() {
    for (const owner of containers) {
      const html = render(owner.root);
      if (html !== owner.html) assertValidDocumentStructure(owner.root);
      if (owner.row) {
        const loop = structure.loops?.find(loop => loop.name === owner.key);
        const field = loop?.fields?.find(field => field.name === owner.field);
        owner.row[owner.field] = html !== owner.html && loop?.binding === "grading_system" && field && getGradingColumnRole(field) === "criteria"
          ? formatGradingCriteria(html, loop.gradingRowBindings?.[owner.rowIndex]) : html;
      }
      else next[owner.key] = html;
    }
    return next;
  }
  return { contents: next, targets, sections, containers, managed, managedKeys, finish,
    catalogue: sections.map(section => ({ ...section.public, actions: section.actions, targets: [...targets.values()].filter(target => target.key === section.key && target !== section &&
      ["embedded_table", "block", "text", "list_item"].includes(target.kind)).map(target => target.public) })) };
}

module.exports = { buildOperationDocument, idFor, parse, render, textOf, descendants, tableRows, tableGrid, setAttribute, cloneNode, escape, assertValidDocumentStructure };
