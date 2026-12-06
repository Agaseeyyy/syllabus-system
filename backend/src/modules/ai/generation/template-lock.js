// Read-only resolution of the template's AI-editable entries under the DB
// fixed mapping (template.lockedFields). A name snapshotted there is fixed even
// when the entry's own locked flag was lost on re-analysis, so every consumer
// that enumerates "what the AI may write" must read this module instead of
// re-deriving the rules (the strategy catalogue, the managed manifest and the
// full-mode conflict guard all did, and drifted apart).
//
// Deliberately free of project imports beyond the shared package: requiring the
// templates module (or its utils) here pulled template.service and the Prisma
// client into the request-entity resolver.
const { isAiEditableTemplateField } = require("@syllabus-system/shared");
const {
  lockedFieldNames,
  isAiEnabledVariable,
  editableLoops,
} = require("../../../shared/utils/ai-editability");

// Columns fixed in every saved row snapshot of a loop stay fixed even when the
// field's own locked flag says writable. An empty snapshot fixes no column; a
// fully locked loop is judged separately by editableLoops.
function pinnedLoopFieldNames(loop, lockedFields) {
  const pinnedRows = loop?.name ? lockedFields?.[loop.name] : null;
  if (!Array.isArray(pinnedRows) || pinnedRows.length === 0) return new Set();
  const names = (loop.fields ?? [])
    .map(field => (typeof field === "string" ? field : field?.name))
    .filter(Boolean);
  return new Set(names.filter(name => pinnedRows.every(row =>
    row && typeof row === "object" && !Array.isArray(row) && Object.hasOwn(row, name))));
}

function labelOf(entry) {
  return entry?.label ?? entry?.title ?? entry?.name ?? "";
}

// Signatory variables are labelled "Approved:"/"Reviewed:" in the document,
// which is useless as a refusal name. Fall back to the binding/key words for
// those, while keeping every real field label untouched.
function fixedEntryLabel(entry) {
  const label = labelOf(entry);
  if (label && !/^(?:approved|reviewed|signature)\b/i.test(label)) return label;
  return String(entry?.binding ?? entry?.name ?? "")
    .split("_")
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

// The columns the fixed mapping removes from a loop, plus whether the whole
// loop is fixed. A snapshot pins only the columns present in every saved row;
// a non-array marker (the operation-document representation) fixes the table.
// An empty array keeps its existing generic meaning: no column is pinned.
function fixedLoopFields(loop, lockedFields) {
  if (!loop?.name || !Object.hasOwn(lockedFields ?? {}, loop.name)) {
    return { whole: false, fields: [] };
  }
  const marker = lockedFields[loop.name];
  if (Array.isArray(marker) && marker.length === 0) return { whole: false, fields: [] };
  const fields = (loop.fields ?? []).filter(field => field && typeof field === "object");
  if (fields.length === 0) return { whole: false, fields: [] };
  const pinned = Array.isArray(marker)
    ? pinnedLoopFieldNames(loop, lockedFields)
    : new Set(fields.map(field => field.name));
  const fixedFields = fields.filter(field =>
    pinned.has(field.name) || !isAiEditableTemplateField(field, loop));
  const editableRemaining = fields.filter(field =>
    isAiEditableTemplateField(field, loop) && !pinned.has(field.name));
  return { whole: editableRemaining.length === 0, fields: fixedFields };
}

/**
 * Every entry the DB fixed mapping owns, kept separate from the editable
 * catalogue. The classifier needs to recognize these names so it can refuse
 * them instead of mapping "grading computation" onto the nearest editable
 * rubric section. Scalar entries and whole fixed loops carry their label and
 * fields; a partially pinned loop contributes one entry per fixed column.
 *
 * @param {object} structure - Template.structure from DB
 * @param {Record<string, unknown>} [lockedFields] - Template.lockedFields
 * @returns {Array<object>}
 */
function fixedEntries(structure, lockedFields = {}) {
  const fixedNames = lockedFieldNames({ lockedFields });
  const entries = [];
  for (const variable of structure?.variables ?? []) {
    if (!variable?.name || !fixedNames.has(variable.name)) continue;
    entries.push({
      key: variable.name,
      label: fixedEntryLabel(variable),
      kind: "field",
      section: null,
      sectionLabel: null,
      field: null,
      fields: [],
      binding: variable.binding ?? null,
      valueSource: variable.valueSource ?? null,
      entry: variable,
    });
  }
  for (const loop of structure?.loops ?? []) {
    if (!loop?.name || !fixedNames.has(loop.name)) continue;
    const state = fixedLoopFields(loop, lockedFields);
    if (state.whole) {
      entries.push({
        key: loop.name,
        label: labelOf(loop),
        kind: "table",
        section: loop.name,
        sectionLabel: labelOf(loop),
        field: null,
        fields: state.fields.map(field => ({ name: field.name, label: labelOf(field) || field.name })),
        binding: loop.binding ?? null,
        valueSource: loop.valueSource ?? null,
        entry: loop,
      });
      continue;
    }
    for (const field of state.fields) {
      entries.push({
        key: loop.name,
        label: labelOf(field) || field.name,
        kind: "field",
        section: loop.name,
        sectionLabel: labelOf(loop),
        field: field.name,
        fields: [],
        binding: field.binding ?? null,
        valueSource: field.valueSource ?? loop.valueSource ?? null,
        entry: field,
      });
    }
  }
  return entries;
}

/**
 * Every entry the AI may write, with the fixed mapping applied: scalars pinned
 * by name are dropped, fully locked loops are dropped, and a partially locked
 * loop keeps only the columns that are not pinned in every saved row.
 *
 * @param {object} structure - Template.structure from DB
 * @param {Record<string, unknown>} [lockedFields] - Template.lockedFields
 * @returns {Array<object>}
 */
function editableEntries(structure, lockedFields = {}) {
  const fixed = lockedFieldNames({ lockedFields });
  const pinnedByLoop = new Map((structure?.loops ?? [])
    .map(loop => [loop.name, pinnedLoopFieldNames(loop, lockedFields)]));
  return [
    ...(structure?.variables ?? []).filter(variable =>
      isAiEnabledVariable(variable) && !fixed.has(variable.name)),
    ...editableLoops(structure, fixed)
      .map(loop => {
        const pinned = pinnedByLoop.get(loop.name);
        if (!pinned || pinned.size === 0) return loop;
        return { ...loop, fields: (loop.fields ?? []).filter(field => !pinned.has(field.name)) };
      })
      .filter(loop => (loop.fields ?? []).length > 0),
  ];
}

// The section keys the classifier may route among: the editable entries that
// still own a writable field. Shared by the strategy catalogue and the
// full-mode conflict guard so a fixed scalar can never be counted as a section.
function editableSectionKeys(structure, lockedFields = {}) {
  return editableEntries(structure, lockedFields)
    .filter(entry => Array.isArray(entry.fields)
      ? entry.fields.some(field => isAiEditableTemplateField(field, entry))
      : isAiEditableTemplateField(entry))
    .map(entry => entry.name);
}

module.exports = {
  pinnedLoopFieldNames,
  fixedLoopFields,
  fixedEntries,
  editableEntries,
  editableSectionKeys,
};
