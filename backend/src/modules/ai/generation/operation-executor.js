"use strict";

const { DocumentOperationSchema, getTopicContentField } = require("@syllabus-system/shared");
const { buildOperationDocument, tableGrid, render, parse, textOf } = require("./operation-document");
const { applyTextOperation, ReplacementTextSchema } = require("./operation-text");
const { applyTableOperation } = require("./operation-tables");

function operationError(message, reasonCode = "INVALID_PLAN") {
  const error = new Error(message);
  error.reasonCode = reasonCode;
  return error;
}

function validateOperationTarget(document, operation, { validateTextRange = true } = {}) {
  const target = document.targets.get(operation.targetId);
  if (!target) throw operationError("The selected target does not exist in this document version.", "STALE_TARGET");
  if (!target.actions.includes(operation.kind)) {
    const fixed = target.kind === "regular_table" && ["insert_columns", "delete_columns", "move_columns", "merge_cells", "split_cell"].includes(operation.kind);
    throw operationError(fixed ? "This table's columns and cell layout are defined by the template. Edit its permitted cells or rows instead." : "The selected target does not permit this operation. Use an editable target and one of its listed actions.", "UNSUPPORTED_OPERATION");
  }
  if (new Set(operation.selectionIds).size !== operation.selectionIds.length) throw operationError("A structural selection contains duplicate targets.");
  const selected = operation.selectionIds.map(id => document.targets.get(id));
  if (selected.some(entry => !entry || entry.key !== target.key)) throw operationError("Selections must belong to the operation's section.");
  if (operation.anchorId && (!document.targets.has(operation.anchorId) || document.targets.get(operation.anchorId).key !== target.key)) throw operationError("The insertion anchor must belong to the operation's section.");
  if (["replace_text", "delete_text", "format_text"].includes(operation.kind) && operation.findText === "") throw operationError("Use a nonempty exact range, or null for the complete selected text target.");
  if (validateTextRange && ["replace_text", "insert_text", "delete_text", "format_text"].includes(operation.kind) && operation.findText) {
    const text = textOf(target.node ?? target.root);
    const index = text.indexOf(operation.findText);
    if (index < 0 || index !== text.lastIndexOf(operation.findText)) {
      const error = operationError("The text range must occur exactly once inside its target. Copy it from the catalogue and select a smaller unique cell or block when necessary.");
      error.planFeedback = { targetId: target.id, findText: operation.findText, selectedText: text.slice(0, 2000),
        matchingTargets: [...document.targets.values()].filter(candidate => {
          if (candidate.key !== target.key || !candidate.actions.includes(operation.kind)) return false;
          const candidateText = textOf(candidate.node ?? candidate.root);
          const at = candidateText.indexOf(operation.findText);
          return at >= 0 && at === candidateText.lastIndexOf(operation.findText);
        }).map(candidate => ({ id: candidate.id, kind: candidate.kind })) };
      throw error;
    }
  }
  if (operation.kind === "format_text" && !operation.mark) throw operationError("AI formatting supports bold, italic, underline and strikethrough. Use the editor toolbar for other styles.", "UNSUPPORTED_OPERATION");
  if (operation.kind === "set_list" && !operation.listType) throw operationError("Specify an ordered or unordered list.");
  if (operation.kind === "set_list" && selected.some(entry => entry.kind !== "block" || (entry.owner ?? entry) !== (target.owner ?? target))) throw operationError("Select text blocks from the same field for list conversion.");
  if (["delete_rows", "move_rows", "delete_columns", "move_columns", "merge_cells"].includes(operation.kind) && !selected.length) throw operationError("Select the existing rows, columns or cells to change.");
  return target;
}

function generationSchemaFor(operation, target, z) {
  if (operation.kind === "replace_text") return ReplacementTextSchema;
  if (operation.kind === "insert_text") return ReplacementTextSchema;
  if (operation.kind === "insert_rows" && target.kind === "regular_table") {
    return z.array(z.object(Object.fromEntries(target.fields.map(field => [field.name, z.string()]))).strict()).length(operation.count);
  }
  if (operation.kind === "insert_rows") return z.array(z.array(z.string()).length(tableGrid(target.node).width)).length(operation.count);
  if (operation.kind === "insert_columns") return z.array(z.array(z.string()).length(tableGrid(target.node).rows.length)).length(operation.count);
  return null;
}

function applyRegularRows(document, table, operation, payload) {
  const rows = document.contents[table.key];
  const selected = operation.selectionIds.map(id => document.targets.get(id));
  if (selected.some(target => target.kind !== "regular_row" || target.section !== table || !rows.includes(target.row))) throw operationError("Select existing rows from this regular table.");
  const anchor = operation.anchorId && document.targets.get(operation.anchorId);
  if (anchor && (anchor.kind !== "regular_row" || anchor.section !== table || !rows.includes(anchor.row))) throw operationError("Choose an existing row from this table as the insertion anchor.");
  if (operation.kind === "insert_rows") {
    if (!Array.isArray(payload?.value) || payload.value.length !== operation.count || payload.newRowIds?.length !== operation.count || payload.newRowIds.some(id => typeof id !== "string" || !id) || new Set(payload.newRowIds).size !== operation.count) throw operationError("The inserted rows need server-issued unique identities and the requested row count.");
    const fields = new Set(table.fields.map(field => field.name));
    const existingIds = new Set(rows.map(row => row._rowId));
    const added = payload.value.map((row, index) => {
      if (!row || Array.isArray(row) || Object.keys(row).some(field => !fields.has(field)) || table.fields.some(field => typeof row[field.name] !== "string")) throw operationError("New rows must contain exactly the editable template fields.");
      if (existingIds.has(payload.newRowIds[index])) throw operationError("A new row cannot reuse an existing row identity.");
      const result = { ...row, _rowId: payload.newRowIds[index] };
      if (getTopicContentField(table.entry)) result._sdgIds = "[]";
      return result;
    });
    const at = anchor ? rows.indexOf(anchor.row) + (operation.position === "after" ? 1 : 0) : rows.length;
    rows.splice(at, 0, ...added);
  } else if (operation.kind === "delete_rows") {
    if (rows.length - selected.length < (table.entry.minRows ?? 1)) throw operationError("The table must retain its required minimum row count.", "CONSTRAINT_VIOLATION");
    selected.forEach(target => rows.splice(rows.indexOf(target.row), 1));
  } else if (operation.kind === "move_rows") {
    if (anchor && selected.includes(anchor)) throw operationError("Choose a destination outside the moved rows.");
    const moving = rows.filter(row => selected.some(target => target.row === row));
    moving.forEach(row => rows.splice(rows.indexOf(row), 1));
    const at = anchor ? rows.indexOf(anchor.row) + (operation.position === "after" ? 1 : 0) : rows.length;
    rows.splice(at, 0, ...moving);
  }
}

// Read the week range a cell NAMES (e.g. "Weeks 2-3", "Week 5"), never every
// digit it contains: rich-text cells carry inline CSS (margin-top:0pt) and
// contact-hour counts, none of which are week numbers.
function weekSpanOf(text) {
  const plain = String(text ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ");
  const named = plain.match(/\bweeks?\s*(\d+)(?:\s*[-–]\s*(\d+))?/i);
  const bare = plain.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
  const match = named ?? bare;
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : start;
  return Number.isInteger(start) && Number.isInteger(end) && end >= start ? { start, end } : null;
}

// Only the week cells this edit actually changes are judged, and only by the
// week range each names. An untouched cell's incidental digits (inline CSS,
// contact hours) and a styled cell's styling are not week numbers.
function assertWeekChanges({ candidate, originals = [], weekField, termWeeks, careWeeks = [] }) {
  if (!weekField || !Number.isInteger(termWeeks)) return;
  const byRowId = new Map(originals.filter(row => row?._rowId).map(row => [row._rowId, row]));
  for (let index = 0; index < candidate.length; index += 1) {
    const row = candidate[index];
    if (!row || typeof row !== "object") continue;
    const original = (row._rowId && byRowId.get(row._rowId)) || originals[index];
    const before = original ? String(original[weekField] ?? "") : null;
    const after = String(row[weekField] ?? "");
    if (before !== null && before === after) continue;
    const span = weekSpanOf(after);
    if (!span) continue;
    if (span.start < 1 || span.end > termWeeks) throw operationError(`Generated week values must fall between 1 and ${termWeeks}.`, "INVALID_GENERATION");
    if (careWeeks.some(weekNumber => weekNumber >= span.start && weekNumber <= span.end)) {
      throw operationError("Instructional rows cannot be inserted into an institutional CARE week.", "CONSTRAINT_VIOLATION");
    }
  }
}

function applyOperationGroup(value, authorization, changes, structure, reviewLocations) {
  const operations = authorization.operations.map(operation => DocumentOperationSchema.parse(operation));
  const key = authorization.targetSection;
  const definition = authorization.definition;
  const effectiveStructure = structure ?? (Array.isArray(value) ? { loops: [definition], variables: [] } : { variables: [definition], loops: [] });
  const document = buildOperationDocument({ contents: { [key]: value }, structure: effectiveStructure, keys: [key] });
  if (new Set(operations.map(operation => operation.id)).size !== operations.length) throw operationError("Operation identities must be unique.");
  const payloads = new Map((changes?.values ?? []).map(payload => [payload.operationId, payload]));
  if (payloads.size !== (changes?.values ?? []).length || [...payloads.keys()].some(id => !operations.some(operation => operation.id === id))) throw operationError("The proposed values contain unknown or duplicated operation identities.");
  const completed = new Set(authorization.completedOperationIds ?? []);
  const locations = [];
  const address = (target, node) => {
    const owner = target.owner ?? target;
    const path = [];
    let current = node;
    while (current && current !== owner.root) {
      const index = current.parentNode?.childNodes.indexOf(current) ?? -1;
      if (index < 0) return null;
      path.unshift(index);
      current = current.parentNode;
    }
    if (node && !current) return null;
    return { rowId: owner.rowId ?? null, field: owner.field ?? null, path: node ? path : null };
  };
  for (const operation of operations) {
    if (operation.dependsOn.some(id => !completed.has(id))) throw operationError("Review dependent operations together in their original order.", "DEPENDENCY_REQUIRED");
    const target = validateOperationTarget(document, operation);
    const owner = target.owner ?? target;
    if (owner.row && !document.contents[owner.key].includes(owner.row)) throw operationError("The selected row was removed by an earlier operation.", "STALE_TARGET");
    if (target.node) {
      let node = target.node;
      while (node && node !== owner.root) node = node.parentNode?.childNodes.includes(node) ? node.parentNode : null;
      if (!node) throw operationError("The selected content was removed or replaced by an earlier operation.", "STALE_TARGET");
    }
    const payload = payloads.get(operation.id);
    const selected = operation.selectionIds.map(id => document.targets.get(id));
    const locationTarget = target.kind === "embedded_table" || operation.kind === "set_list" ? selected[0] ?? target : target;
    const locationOwner = locationTarget.owner ?? locationTarget.table?.owner ?? locationTarget;
    let locationNode = locationTarget.node ?? locationTarget.root;
    if (locationTarget.kind === "embedded_row") locationNode = locationNode.childNodes.find(node => ["td", "th"].includes(node.nodeName));
    if (locationTarget.kind === "embedded_table" || locationTarget.kind === "embedded_column") {
      const table = locationTarget.table ?? locationTarget;
      locationNode = tableGrid(table.node).cells[0]?.node;
    }
    const location = { id: operation.id, target: { ...locationOwner, root: locationOwner.root }, node: locationNode,
      before: address(locationOwner, locationNode) };
    if (target.kind === "regular_table") {
      const row = selected[0]?.row;
      location.before = row ? { rowId: row._rowId ?? selected[0].id, field: null, path: null } : null;
      location.regularRow = row;
    }
    const previousRows = operation.kind === "insert_rows" && target.kind === "embedded_table" ? new Set(tableGrid(target.node).rows) : null;
    if (["replace_text", "insert_text", "insert_rows", "insert_columns"].includes(operation.kind) && !payload) throw operationError("The proposed values are missing an authorized operation.");
    if (target.kind === "regular_table") applyRegularRows(document, target, operation, payload);
    else if (["insert_rows", "delete_rows", "move_rows", "insert_columns", "delete_columns", "move_columns", "merge_cells", "split_cell"].includes(operation.kind)) {
      const table = target.kind === "embedded_table" ? target : target.table;
      applyTableOperation(table, operation, payload?.value, document.targets);
    } else {
      let original = operation.kind === "format_text" ? render(owner.root) : null;
      const replacement = ["replace_text", "insert_text"].includes(operation.kind) ? ReplacementTextSchema.parse(payload.value) : payload?.value;
      const formatted = replacement && typeof replacement === "object" ? replacement : null;
      if (operation.kind === "insert_text" && formatted?.marks.some(mark => !formatted.text.includes(mark.findText) || formatted.text.indexOf(mark.findText) !== formatted.text.lastIndexOf(mark.findText))) throw operationError("Formatting must select a unique phrase in the supplied text.");
      const added = applyTextOperation(target, operation, formatted ? formatted.text : replacement, selected);
      if (added) location.node = added;
      if (formatted?.marks.length) {
        original = render(owner.root);
        for (const mark of formatted.marks) applyTextOperation(operation.kind === "insert_text" ? owner : target, { ...operation, kind: "format_text", findText: mark.findText, mark: mark.mark });
      }
      if (original !== null) {
        const candidate = render(owner.root);
        const shape = node => {
          const children = (node.childNodes ?? []).flatMap(shape);
          return ["#document-fragment", "#text", "#comment", "strong", "b", "em", "i", "u", "s", "strike"].includes(node.nodeName) ? children : [{ tag: node.nodeName, children }];
        };
        const before = parse(original);
        const after = parse(candidate);
        if (textOf(before) !== textOf(after) || shape(before).length && JSON.stringify(shape(before)) !== JSON.stringify(shape(after))) throw operationError("Formatting changed the document text or block structure. No changes were applied.", "INVALID_GENERATION");
      }
    }
    if (previousRows) {
      location.node = tableGrid(target.node).rows.find(row => !previousRows.has(row))?.childNodes.find(node => ["td", "th"].includes(node.nodeName));
    }
    if (target.kind === "regular_table" && operation.kind === "insert_rows") location.regularRow = document.contents[key].find(row => row._rowId === payload.newRowIds[0]);
    locations.push(location);
    completed.add(operation.id);
  }
  const candidate = document.finish()[key];
  if (reviewLocations) for (const location of locations) {
    const after = location.regularRow
      ? document.contents[key].includes(location.regularRow) ? { rowId: location.regularRow._rowId ?? location.before?.rowId, field: null, path: null } : null
      : address(location.target, location.node);
    reviewLocations.push({ id: location.id, before: location.before, after });
  }
  if (Array.isArray(candidate)) {
    const week = definition.fields?.find(field => field.semantic?.role === "week_range" || field.binding === "week_range");
    if (week) {
      assertWeekChanges({
        candidate,
        originals: Array.isArray(value) ? value : [],
        weekField: week.name,
        termWeeks: authorization.constraints?.termWeeks,
        careWeeks: authorization.constraints?.careWeeks ?? [],
      });
    }
  }
  return candidate;
}

function operationReviewMetadata(group, value, structure) {
  const locations = [];
  applyOperationGroup(value, group.authorization, group.changes, structure, locations);
  return group.authorization.operations.map(operation => ({ id: operation.id, kind: operation.kind,
    instruction: operation.instruction, dependsOn: operation.dependsOn,
    location: locations.find(location => location.id === operation.id) }));
}

module.exports = { applyOperationGroup, generationSchemaFor, validateOperationTarget, operationError, operationReviewMetadata, weekSpanOf, assertWeekChanges };
