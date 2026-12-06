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
  editableEntries,
  editableSectionKeys,
};
