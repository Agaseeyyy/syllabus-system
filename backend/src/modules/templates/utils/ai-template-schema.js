const { z } = require("zod");
const { isAiEditableTemplateField, getTopicContentField, TOPIC_SDG_IDS } = require("@syllabus-system/shared");
const {
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_DEFAULT_MIN_ROWS,
  CARE_WEEK_ROW_TYPE,
  NORMAL_WEEK_ROW_TYPE,
  ROW_TYPE_FIELD,
} = require("./constants");
const {
  isCurriculumPoCoMatrixLoop,
  isTableInstructionLoop,
} = require("../../templates/structure/rendering");
const { isAnchorBasedLoop } = require("../structure/anchor-detection");
const {
  isCareWeekFlagField,
  COURSE_INFO_BINDINGS,
} = require("../analysis/bindings");

/**
 * Keep in sync with frontend `frontend/src/utils/syllabus.utils.ts`
 * (draft editor row counts / reference minimums).
 *
 * FIXED_LOOP_LENGTHS: loops pinned to an exact AI/output row count (optional).
 */
const FIXED_LOOP_LENGTHS = {};

const MIN_LOOP_LENGTHS = {};

const DEFAULT_LOOP_MIN = TEMPLATE_DEFAULT_MIN_ROWS;
const DEFAULT_LOOP_MAX = TEMPLATE_DEFAULT_MAX_ROWS;
// Reference loops/scalars must always request a credible bibliography size.
const REFERENCE_LOOP_MIN = 15;
const REFERENCE_LOOP_MAX = 25;
const NORMAL_ROW_TYPE = NORMAL_WEEK_ROW_TYPE;

function loopFieldNames(loop) {
  return [
    ...new Set(
      (loop?.fields ?? [])
        .map((f) => (typeof f === "string" ? f : f && f.name))
        .filter(Boolean),
    ),
  ];
}

function getLoopArrayBounds(loop, options = {}) {
  const loopName = loop?.name;
  const expectedCount = Number(options?.expectedLoopRowCounts?.[loopName]);
  const binding = typeof loop?.binding === "string" ? loop.binding : "";
  const semanticRole = loop?.semantic?.confirmed ? loop.semantic.role : "";
  if (["calendar", "grading"].includes(loop?.valueSource)) {
    const count = (loop.templateRows ?? loop.exampleRows ?? []).length;
    if (count) return { minItems: count, maxItems: count };
  }
  const isAnchored = isAnchorBasedLoop(loop);

  if (isAnchored) {
    if (Number.isInteger(expectedCount) && expectedCount > 0) {
      return { minItems: expectedCount, maxItems: expectedCount };
    }
    const rowSpan = Number(loop?.source?.rowSpan);
    if (Number.isInteger(rowSpan) && rowSpan > 0) {
      return { minItems: rowSpan, maxItems: rowSpan };
    }
    return { minItems: 1, maxItems: 12 };
  }

  if (isCurriculumPoCoMatrixLoop(loop)) {
    return { minItems: 1, maxItems: 1 };
  }

  // Course outcomes follow the selected PO count when creation anchors supply
  // it. A request without selected outcomes retains the flexible fallback.
  if (binding === "course_outcomes" || semanticRole === "course_outcomes") {
    if (Number.isInteger(expectedCount) && expectedCount > 0) {
      return { minItems: expectedCount, maxItems: expectedCount };
    }
    return { minItems: 2, maxItems: 15 };
  }

  if (isTableInstructionLoop(loop)) {
    if (Number.isInteger(expectedCount) && expectedCount > 0) {
      return { minItems: Math.min(expectedCount, DEFAULT_LOOP_MIN), maxItems: Math.max(expectedCount, DEFAULT_LOOP_MAX) };
    }
    return { minItems: DEFAULT_LOOP_MIN, maxItems: DEFAULT_LOOP_MAX };
  }

  const fixed = FIXED_LOOP_LENGTHS[loopName];
  if (typeof fixed === "number") {
    return { minItems: fixed, maxItems: fixed };
  }

  // Bindings are the classifier's role decision; unbound loops take the
  // neutral defaults below. The name-pattern branches were deleted in
  // Phase 5 — a missing role is a re-analysis problem, not a guessing one.
  const minConfigured = MIN_LOOP_LENGTHS[loopName];
  if (typeof minConfigured === "number") {
    return {
      minItems: minConfigured,
      maxItems: Math.max(minConfigured + 25, 30),
    };
  }

  if (binding === "course_requirements") {
    return { minItems: 1, maxItems: 6 };
  }

  if (binding === "references") {
    const configuredMin =
      Number.isInteger(loop?.minRows) && loop.minRows >= 1 ? loop.minRows : 10;
    const min = Math.max(configuredMin, REFERENCE_LOOP_MIN);
    const max = Math.min(
      Math.max(
        Number.isInteger(loop?.maxRows) && loop.maxRows >= min
          ? loop.maxRows
          : REFERENCE_LOOP_MAX,
        min,
      ),
      REFERENCE_LOOP_MAX,
    );
    return { minItems: min, maxItems: max };
  }

  if (
    binding === "program_outcomes" ||
    binding === "constructive_alignment"
  ) {
    return { minItems: 1, maxItems: 12 };
  }

  return { minItems: DEFAULT_LOOP_MIN, maxItems: DEFAULT_LOOP_MAX };
}

// Sign-off bindings carry the author's identity and course-info bindings are
// autofilled from course records. The model must never write them; it can
// only invent names or numbers. Toggling AI on cannot override this.
const NEVER_AI_BINDINGS = new Set(["sign_off", ...COURSE_INFO_BINDINGS]);
const NEVER_AI_SOURCES = new Set(["template", "program", "course", "grading", "calendar", "choice"]);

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

// Unlocked, non-control fields the AI may fill for this loop.
function editableLoopFields(loop) {
  return (loop?.fields ?? []).filter(
    (field) => field && isAiEditableTemplateField(field, loop),
  );
}

// Weekly roles come from saved semantic mappings, independently of labels.
function isLearningPlanLoop(loop) {
  return isTableInstructionLoop(loop);
}

// What a column MEANS is whatever the template declares for it: a confirmed
// semantic role, else the binding the author chose (the same convention
// isCareWeekFlagField uses). A column's name never declares anything — the
// engine has guessed "week"/"topic"/"references" before and written into cells
// the template does not have.
function columnMeaning(field) {
  if (field?.semantic?.confirmed) return field.semantic.role ?? null;
  return typeof field?.binding === "string" ? field.binding : null;
}

function fieldByMeaning(fields, meaning) {
  return fields.find(field => columnMeaning(field) === meaning)?.name ?? null;
}

function learningPlanColumnRoles(loop) {
  const fields = (loop?.fields ?? [])
    .map((f) => (typeof f === "string" ? { name: f } : f))
    .filter((f) => f?.name);
  return {
    weekField: fieldByMeaning(fields, "week_range"),
    topicField: fieldByMeaning(fields, "learning_content"),
    careWeekField: fieldByMeaning(fields, "care_week_flag"),
    referencesField: fieldByMeaning(fields, "references"),
  };
}

// A loop supports care-week rows when any field is bound as the care week
// marker (binding-only since Phase 5 deleted the name-pattern fallback).
function supportsCareWeekRows(loop) {
  return (loop?.fields ?? []).some((field) => isCareWeekFlagField(field));
}

// A loop is fully locked when its name is snapshotted in lockedFields AND no
// editable fields remain. A partially locked loop (some cells locked, e.g. a
// fixed anchor column) stays in generation with only its unlocked fields.
function isLoopFullyLocked(loop, locked) {
  const lockedNames = locked ?? new Set();
  if (!loop?.name || !lockedNames.has(loop.name)) return false;
  return editableLoopFields(loop).length === 0;
}

// Structural: learning-plan / TLM weekly matrix fingerprint.
// Purely structural: 7-column weekly matrix with no locked anchor.
// Anchor-based loops (locked + unlocked) are excluded; learning plan is non-anchor.
function isLearningPlanStructuralLoop(loop) {
  return loop?.semantic?.confirmed === true && loop.semantic.role === "learning_plan";
}

// Structural: alignment / constructive alignment matrix fingerprint.
// Any anchor-based loop (locked anchor + unlocked target) is alignment-bearing,
// excluding curriculum matrix and learning-plan loops.
function isAlignmentStructuralLoop(loop) {
  if (!loop?.fields || loop.fields.length === 0) return false;
  if (isCurriculumPoCoMatrixLoop(loop)) return false;
  if (isLearningPlanStructuralLoop(loop)) return false;
  return isAnchorBasedLoop(loop);
}

// Structural detection: a loop that pairs an anchor with generated fields
// — row-pinned 1:1 to selected POs. Purely locked vs unlocked, no name regex.
function isOutcomeBearingLoop(loop) {
  if (!loop?.name || isCurriculumPoCoMatrixLoop(loop)) return false;
  if (isLearningPlanStructuralLoop(loop)) return false;
  return isAnchorBasedLoop(loop);
}

function editableVariableNames(structure, locked) {
  return (structure.variables ?? [])
    .filter((v) => isAiEnabledVariable(v) && !(locked ?? new Set()).has(v.name))
    .map((v) => v.name);
}

function richTextVariableNames(structure) {
  return new Set(
    (structure.variables ?? [])
      .filter((v) => isAiEnabledVariable(v) && v.richText)
      .map((v) => v.name),
  );
}

function editableLoops(structure, locked) {
  const lockedNames = locked ?? new Set();
  return (structure.loops ?? []).flatMap((loop) => {
    // Per-field filter first: partially locked loops stay included with their
    // locked fields removed from the row shape below. Only fully locked loops
    // (no editable fields left) are excluded via the lockedFields snapshot.
    if (!isAiEnabledLoop(loop) || isLoopFullyLocked(loop, lockedNames))
      return [];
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

function buildJsonShapeGuide(structure, options) {
  const lines = [];
  const include = name => options?.mode === "section" ? name === options.targetSection
    : options?.mode === "segment" ? options.includeKeys?.includes(name) : true;
  const locked = lockedFieldNames(options);
  const richText = richTextVariableNames(structure);

  for (const name of editableVariableNames(structure, locked).filter(include)) {
    const variable = (structure.variables ?? []).find((v) => v.name === name);
    const aiHint = variable?.aiConfig?.promptHint ? ` — ${variable.aiConfig.promptHint}` : "";
    const htmlHint = richText.has(name)
      ? " (string, formatted HTML — use semantic HTML: <p>, <strong>, <em>, <u>, <sup>, <sub>, <ul>/<ol>/<li>, <table><tr><th>/<td> where structured text, lists, formulas, or rubrics apply)"
      : " (string; narrative text may use semantic inline HTML such as <strong> and <em>; keep IDs and metadata unchanged)";
    lines.push(`- "${name}"${htmlHint}${aiHint}${variable?.semantic?.confirmed ? `; saved role: ${variable.semantic.role}` : ""}`);
  }

  for (const loop of editableLoops(structure, locked).filter(loop => include(loop.name))) {
    const { minItems, maxItems } = getLoopArrayBounds(loop, options);
    const careWeekHint = loop.supportsCareWeek
      ? `; "${ROW_TYPE_FIELD}" must be "${NORMAL_ROW_TYPE}" or "${CARE_WEEK_ROW_TYPE}"`
      : "";
    const hint = loop.aiConfig?.promptHint ? ` — ${loop.aiConfig.promptHint}` : "";
    lines.push(
      `- "${loop.name}" (array of ${minItems === maxItems ? `${minItems}` : `${minItems}–${maxItems}`} objects; each object keys: ${loop.fields.map((f) => `"${typeof f === "string" ? f : f.name}"`).join(", ")}${careWeekHint})${hint}`,
    );
    lines.push("  Narrative cell strings may use semantic HTML paragraphs, emphasis and lists. Bold CO/CI identifier prefixes and genuine topic headings; keep statements in normal weight and preserve IDs/metadata. Use the template's document styling.");
    if (loop.semantic?.confirmed) {
      lines.push(`  Saved section role: ${loop.semantic.role}. Keys are identifiers, not descriptions. Use the saved column roles:`);
      for (const field of loop.fields) {
        if (!field.semantic?.confirmed) continue;
        // §98: topic-outcome cells are line-separated by the model; the server
        // renders them as an ordered list. Other roles keep the generic hint.
        const formatHint = field.semantic.role === "learning_outcome"
          ? " — REQUIRED on every row; one measurable outcome per line, no manual numbering or list markup; the server renders the ordered list"
          : "";
        lines.push(`  "${field.name}": ${field.semantic.role} (${field.label || field.name})${formatHint}`);
      }
    }
    if (getTopicContentField(loop)) lines.push(`  Also return "${TOPIC_SDG_IDS}" as a JSON string containing only applicable allowedCourseSdgs IDs; use [] when none apply. Do not write SDG names, codes, headings or footers in the topic content: the server renders the structured IDs.`);
  }

  return lines.join("\n");
}

/**
 * Send JSON Schema (with `$schema`) so @google/genai routes to `responseJsonSchema`.
 * Use loose array items (no min/max/required on rows) — Zod enforces counts after parse.
 *
 * @param {object} structure - Template.structure from DB
 * @param {{ mode: 'full' | 'section', targetSection?: string }} options
 */
function buildGeminiResponseSchema(structure, options) {
  const { mode, targetSection, includeKeys } = options;
  const locked = lockedFieldNames(options);
  const properties = {};

  const include = (key) => {
    if (mode === "section") return key === targetSection;
    if (mode === "segment") return includeKeys?.includes(key);
    return true;
  };

  for (const name of editableVariableNames(structure, locked)) {
    if (!include(name)) continue;
    properties[name] = { type: "string" };
  }

  for (const loop of editableLoops(structure, locked)) {
    if (!include(loop.name)) continue;
    const unique = [...loopFieldNames(loop), ...(getTopicContentField(loop) ? [TOPIC_SDG_IDS] : [])];
    properties[loop.name] = {
      type: "array",
      items: {
        type: "object",
        properties: Object.fromEntries(
          unique.map((fieldName) => [
            fieldName,
            fieldName === ROW_TYPE_FIELD
              ? {
                  type: "string",
                  enum: [NORMAL_ROW_TYPE, CARE_WEEK_ROW_TYPE],
                }
              : { type: "string" },
          ]),
        ),
      },
    };
  }

  return {
    type: "object",
    properties,
    required: Object.keys(properties),
  };
}

function buildZodSchema(structure, options) {
  const { mode, targetSection, includeKeys } = options;
  const locked = lockedFieldNames(options);
  const shape = {};

  const include = (key) => {
    if (mode === "section") return key === targetSection;
    if (mode === "segment") return includeKeys?.includes(key);
    return true;
  };

  for (const name of editableVariableNames(structure, locked)) {
    if (!include(name)) continue;
    const variable = (structure.variables ?? []).find(entry => entry.name === name);
    shape[name] = z.string().describe(variable?.semantic?.confirmed ? variable.semantic.role : variable?.label || name);
  }

  for (const loop of editableLoops(structure, locked)) {
    if (!include(loop.name)) continue;
    const { minItems, maxItems } = getLoopArrayBounds(loop, options);
    const uniqueFields = loopFieldNames(loop);
    const rowShape = Object.fromEntries(
      uniqueFields.map((fieldName) => {
        const field = loop.fields.find(entry => entry.name === fieldName);
        const role = field?.semantic?.role;
        if (fieldName === ROW_TYPE_FIELD) {
          return [fieldName, z.enum([NORMAL_ROW_TYPE, CARE_WEEK_ROW_TYPE])];
        }
        let fieldSchema = z.string();
        // The persistence guard already requires a non-blank topic and week.
        // Enforce the same contract at the generation schema boundary so a
        // model omission is rejected before citation planning instead of
        // becoming a schema-valid empty cell that only fails later.
        if (role === "learning_content" || role === "week_range") {
          fieldSchema = fieldSchema
            .min(1, `"${fieldName}" cannot be empty.`)
            .regex(/\S/, `"${fieldName}" must contain non-whitespace text.`);
        }
        return [fieldName, fieldSchema.describe(role || fieldName)];
      }),
    );
    if (getTopicContentField(loop)) rowShape[TOPIC_SDG_IDS] = z.string().describe("JSON array of relevant allowedCourseSdgs catalog IDs; use [] when none apply. Do not include SDG annotations in topic text.");
    let arr = z.array(z.object(rowShape));
    if (minItems === maxItems) {
      arr = arr.length(minItems);
    } else {
      arr = arr.min(minItems).max(maxItems);
    }
    shape[loop.name] = arr;
  }

  if (mode === "section" || mode === "segment") {
    return z.object(shape);
  }
  return z.object(shape).strict();
}

function assertSchemaNotEmpty(schema, mode, targetSection) {
  const keys = Object.keys(schema.properties ?? {});
  if (keys.length > 0) return;

  if (mode === "section") {
    throw new Error(
      `No editable template fields match section target "${targetSection ?? ""}".`,
    );
  }

  throw new Error("Template has no editable fields for AI generation.");
}

/**
 * Gemini row schemas do not require every cell; omitted keys become undefined after
 * JSON.parse. Fill missing/null values as empty strings before Zod (length bounds
 * stay enforced by Zod only).
 *
 * @param {Record<string, unknown>} parsed
 */
function coerceAiStringsFromStructure(parsed, structure, options) {
  const { mode, targetSection, includeKeys } = options;
  const locked = lockedFieldNames(options);
  const include = (key) => {
    if (mode === "section") return key === targetSection;
    if (mode === "segment") return includeKeys?.includes(key);
    return true;
  };
  const src =
    parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};

  /** @type {Record<string, unknown>} */
  const out = {};

  for (const name of editableVariableNames(structure, locked)) {
    if (!include(name)) continue;
    const v = src[name];
    out[name] = v === undefined || v === null ? "" : String(v);
  }

  for (const loop of editableLoops(structure, locked)) {
    if (!include(loop.name)) continue;
    const uniqueFields = [...loopFieldNames(loop), ...(getTopicContentField(loop) ? [TOPIC_SDG_IDS] : [])];
    const rawRows = Array.isArray(src[loop.name]) ? src[loop.name] : [];

    out[loop.name] = rawRows.map((row) => {
      const r =
        row && typeof row === "object" && !Array.isArray(row) ? row : {};
      const o = {};
      for (const f of uniqueFields) {
        const v = r[f];
        // These are structured IDs, not prose: String([]) becomes an invalid
        // empty string and String([id, id]) loses the JSON array boundaries.
        if (f === TOPIC_SDG_IDS) {
          o[f] = v === undefined || v === null || v === "" ? "[]"
            : Array.isArray(v) ? JSON.stringify(v) : String(v);
          continue;
        }
        o[f] =
          f === ROW_TYPE_FIELD
            ? v === CARE_WEEK_ROW_TYPE
              ? CARE_WEEK_ROW_TYPE
              : NORMAL_ROW_TYPE
            : v === undefined || v === null
              ? ""
              : String(v);
      }
      return o;
    });
  }

  return out;
}

module.exports = {
  lockedFieldNames,
  editableVariableNames,
  editableLoops,
  buildGeminiResponseSchema,
  buildJsonShapeGuide,
  buildZodSchema,
  assertSchemaNotEmpty,
  coerceAiStringsFromStructure,
  getLoopArrayBounds,
  isAiEnabledVariable,
  isAiEnabledLoop,
  editableLoopFields,
  isLoopFullyLocked,
  isOutcomeBearingLoop,
  isAlignmentStructuralLoop,
  isLearningPlanLoop,
  learningPlanColumnRoles,
  fieldByMeaning,
};
