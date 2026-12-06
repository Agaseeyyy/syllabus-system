// Pure AI-editability predicates for template entries. Extracted from the
// templates module so DB-free consumers (the request-entity resolver, the
// request-strategy catalogue) can read them without loading the templates
// barrel, which pulls in template.service and the Prisma client. No project
// imports beyond the shared package: keep this file side-effect free.
const { isAiEditableTemplateField } = require("@syllabus-system/shared");

// Mirrors templates/analysis/bindings COURSE_INFO_BINDINGS. Kept local so this
// pure module never loads the templates module or a database client; it is a
// static vocabulary, not a second source of truth.
const COURSE_INFO_BINDINGS = new Set([
  "course_title",
  "course_code",
  "degree_program",
  "credit_units",
  "course_description",
  "prerequisites",
  "semester",
  "academic_year",
  "instructor_email",
  "contact_hours_lec",
  "contact_hours_lab",
  "consultation_hours",
]);

// Sign-off bindings carry the author's identity and course-info bindings are
// autofilled from course records. The model must never write them; it can
// only invent names or numbers. Toggling AI on cannot override this.
const NEVER_AI_BINDINGS = new Set(["sign_off", ...COURSE_INFO_BINDINGS]);
const NEVER_AI_SOURCES = new Set(["template", "program", "course", "grading", "calendar", "choice"]);

// Unlocked, non-control fields the AI may fill for this loop.
function editableLoopFields(loop) {
  return (loop?.fields ?? []).filter(
    (field) => field && isAiEditableTemplateField(field, loop),
  );
}

function isAiEnabledVariable(variable) {
  if (!variable) return false;
  if (NEVER_AI_SOURCES.has(variable.valueSource)) return false;
  if (variable.binding && NEVER_AI_BINDINGS.has(variable.binding)) return false;
  return Boolean(!variable.locked && variable.aiConfig?.enabled !== false);
}

function isAiEnabledLoop(loop) {
  if (loop?.valueSource === "program" || loop?.valueSource === "calendar") {
    return loop.aiConfig?.enabled !== false && editableLoopFields(loop).length > 0;
  }
  if (["course", "grading"].includes(loop?.valueSource)) {
    // A grading loop's own lock marks it managed (percentages come from the
    // grade source), but its unlocked fields (criteria descriptions) are
    // still writable by generation when the template enables the loop.
    if (loop?.valueSource === "grading") {
      return loop.aiConfig?.enabled !== false && editableLoopFields(loop).length > 0;
    }
    return !loop.locked && loop.aiConfig?.enabled !== false && editableLoopFields(loop).length > 0;
  }
  if (NEVER_AI_SOURCES.has(loop?.valueSource)) return false;
  return Boolean(loop && !loop.locked && loop.aiConfig?.enabled !== false);
}

// Names snapshotted in template.lockedFields are AI-excluded regardless of
// per-entry flag drift (locked/aiConfig flags can be lost on re-analysis).
function lockedFieldNames(options) {
  return new Set(Object.keys(options?.lockedFields ?? {}));
}

// Loop row shape: the AI-editable columns, plus the care-week marker when the
// loop supports care-week rows. Kept in sync with the templates schema by being
// the single implementation both read.
const ROW_TYPE_FIELD = "row_type";

function supportsCareWeekRows(loop) {
  // Mirrors templates isCareWeekFlagField exactly: a confirmed role wins over
  // the binding, so a role-only care-week column is still detected.
  return (loop?.fields ?? []).some(field => {
    if (!field) return false;
    if (field.semantic?.confirmed) return field.semantic.role === "care_week_flag";
    return field.binding === "care_week_flag";
  });
}

// A loop is fully locked when its name is snapshotted in lockedFields AND no
// editable fields remain. A partially locked loop (some cells locked, e.g. a
// fixed anchor column) stays in generation with only its unlocked fields.
function isLoopFullyLocked(loop, locked) {
  const lockedNames = locked ?? new Set();
  if (!loop?.name || !lockedNames.has(loop.name)) return false;
  return editableLoopFields(loop).length === 0;
}

// The loops the AI may write, each reduced to its unlocked row shape. Fully
// locked and non-AI loops are dropped; a partially locked loop stays with the
// columns that are still editable.
function editableLoops(structure, locked) {
  const lockedNames = locked ?? new Set();
  return (structure?.loops ?? []).flatMap((loop) => {
    if (!isAiEnabledLoop(loop) || isLoopFullyLocked(loop, lockedNames)) return [];
    if (!loop?.name) return [];
    const editableFields = editableLoopFields(loop);
    if (editableFields.length === 0) return [];
    return [
      {
        ...loop,
        name: loop.name,
        fields: supportsCareWeekRows(loop)
          ? [...editableFields, { name: ROW_TYPE_FIELD, label: ROW_TYPE_FIELD }]
          : editableFields,
        supportsCareWeek: supportsCareWeekRows(loop),
        // Row-count derivation (getLoopArrayBounds) reads source.rowSpan,
        // binding bounds, and the configured min/max — all must survive this
        // mapping or bound loops silently regress to name-pattern defaults.
        source: loop.source,
        binding: loop.binding,
        minRows: loop.minRows,
        maxRows: loop.maxRows,
      },
    ];
  });
}

module.exports = {
  editableLoopFields,
  isAiEnabledVariable,
  isAiEnabledLoop,
  lockedFieldNames,
  supportsCareWeekRows,
  isLoopFullyLocked,
  editableLoops,
};
