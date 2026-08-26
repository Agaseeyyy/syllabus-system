const { z } = require("zod");
const {
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_DEFAULT_MIN_ROWS,
} = require("./constants");
const {
  CARE_WEEK_ROW_TYPE,
  NORMAL_WEEK_ROW_TYPE,
} = require("./constants");
const {
  isCurriculumPoCoMatrixLoop,
  isTableInstructionLoop,
} = require("../../templates/structure/rendering");
const {
  isPoAnchoredLoop: isStructuralPoAnchoredLoop,
  snapshotLooksLikePo,
  hasMatrixMetadata,
} = require("../structure/anchor-detection");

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
const ROW_TYPE_FIELD = "row_type";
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

function isTemplateControlField(name) {
  return String(name ?? "").startsWith("show_");
}

function supportsCareWeekRows(loop) {
  return (
    loop.fields?.some((field) => field?.name === "show_care_week") ?? false
  );
}

function getLoopArrayBounds(loop, options = {}) {
  const loopName = loop?.name;
  const snapshotForDetection = options?.lockedFields?.[loopName];
  const structuralAnchored = isStructuralPoAnchoredLoop(loop, snapshotForDetection);
  // Contents-aware override: deriveCreationAnchors resolves exact row counts
  // (outcome-anchor count > existing-contents count) and only emits entries
  // for loops that should be pinned, so any positive entry here is exact.
  // rowSpan and config bounds are ignored for pinned loops.
  const expectedCount = Number(options?.expectedLoopRowCounts?.[loopName]);
  if (Number.isInteger(expectedCount) && expectedCount > 0) {
    // Anchor-based loops (locked+unlocked+matrix/PO-snapshot/name fallback) may be fully locked
    // yet still pinned to selected PO count — allow expectedCount even when
    // no editable fields remain, so stale 12-row tails are not enforced.
    const isPoAnchored = structuralAnchored || isStructuralPoAnchoredLoop(loop);
    if (editableLoopFields(loop).length > 0 || isPoAnchored) {
      return { minItems: expectedCount, maxItems: expectedCount };
    }
  }
  // Template-declared row span (e.g. split CAM halves: 12 rows each) is exact.
  // For anchor-based loops the expectedCount above already handled trimming;
  // a raw rowSpan of 12 must not re-pin stale drafts when selected count is smaller.
  const rowSpan = Number(loop?.source?.rowSpan);
  if (Number.isInteger(rowSpan) && rowSpan > 0) {
    const isPoAnchoredRowSpan =
      structuralAnchored ||
      /alignment/i.test(`${loop?.name ?? ""} ${loop?.label ?? ""}`) ||
      isStructuralPoAnchoredLoop(loop, snapshotForDetection);
    if (isPoAnchoredRowSpan && Number.isInteger(expectedCount) && expectedCount > 0) {
      return { minItems: expectedCount, maxItems: expectedCount };
    }
    return { minItems: rowSpan, maxItems: rowSpan };
  }
  if (isCurriculumPoCoMatrixLoop(loop)) {
    // New-style matrix (protectedColIndices set) → 24 explicit rows (12 PO + 12 CO)
    const protectedCols = Array.isArray(loop?.protectedColIndices) ? loop.protectedColIndices : [];
    if (protectedCols.length > 0) {
      return { minItems: 24, maxItems: 24 };
    }
    // Old-style curriculum loop → collapsed to 1 merged row
    return { minItems: 1, maxItems: 1 };
  }

  if (isTableInstructionLoop(loop)) {
    return { minItems: 8, maxItems: 14 };
  }

  const fixed = FIXED_LOOP_LENGTHS[loopName];
  if (typeof fixed === "number") {
    return { minItems: fixed, maxItems: fixed };
  }

  const minConfigured = MIN_LOOP_LENGTHS[loopName];
  if (typeof minConfigured === "number") {
    return {
      minItems: minConfigured,
      maxItems: Math.max(minConfigured + 25, 30),
    };
  }

  const ln = String(loopName).toLowerCase();

  if (ln.includes("requirement")) {
    return { minItems: 1, maxItems: 6 };
  }

  if (ln.includes("reference")) {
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
    ln.includes("framework") ||
    ln.includes("curriculum") ||
    ln.includes("outcome")
  ) {
    return { minItems: 1, maxItems: 12 };
  }

  return { minItems: DEFAULT_LOOP_MIN, maxItems: DEFAULT_LOOP_MAX };
}

function isAiEnabledVariable(variable) {
  return Boolean(variable && !variable.locked && variable.aiConfig?.enabled !== false);
}

function isAiEnabledLoop(loop) {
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
    (f) => f && !f.locked && !isTemplateControlField(f.name),
  );
}

// A loop is fully locked when its name is snapshotted in lockedFields AND no
// editable fields remain. A partially locked loop (some cells locked, e.g. a
// fixed anchor column) stays in generation with only its unlocked fields.
function isLoopFullyLocked(loop, locked) {
  const lockedNames = locked ?? new Set();
  if (!loop?.name || !lockedNames.has(loop.name)) return false;
  return editableLoopFields(loop).length === 0;
}

// Structural detection (naming convention only, never course-specific): a
// loop that pairs an outcome/objective field with indicator/evidence/assessment
// evidence — or whose own name marks it as an alignment matrix. These loops are
// row-pinned 1:1 to the draft's selected program outcomes.
// Fields may be template field objects ({name,label}) OR plain name strings —
// editableLoops() maps fields down to strings before bounds/schema building,
// so both shapes must match the naming regexes.
function loopFieldText(field) {
  if (typeof field === "string") return field;
  return `${field?.name ?? ""} ${field?.label ?? ""}`;
}

function isOutcomeBearingLoop(loop) {
  if (!loop?.name || isCurriculumPoCoMatrixLoop(loop)) return false;
  const ln = String(loop.name).toLowerCase();
  // Structural weekly matrices (teaching-learning plans) must NOT be PO-pinned;
  // they keep existing-row stability (e.g. 11 weeks) instead of the PO count (5).
  if (/learning_plan|tlm|teaching[-_]?learning/.test(ln)) return false;
  // Alignment matrices are outcome-bearing by definition (generic: any loop
  // whose name contains "alignment"). This covers the known set:
  // constructive_alignment_matrix, course_alignment_matrix,
  // alignment_course_outcomes_assessment.
  if (/alignment/i.test(String(loop.name))) return true;
  // Generic fallback: exactly an outcome/indicator pair (2 fields). Narrow to
  // 2 fields to avoid false positives on weekly plans that happen to pair
  // outcome+assessment among 5+ fields.
  const fields = loop.fields ?? [];
  if (fields.length !== 2) return false;
  const hasOutcomeField = fields.some((f) =>
    /outcome|objective/i.test(loopFieldText(f)),
  );
  if (!hasOutcomeField) return false;
  const hasIndicatorField = fields.some((f) =>
    /indicator/i.test(loopFieldText(f)),
  );
  return hasIndicatorField;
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
        name: loop.name,
        fields: supportsCareWeekRows(loop)
          ? [...editableFields, { name: ROW_TYPE_FIELD, label: ROW_TYPE_FIELD }]
          : editableFields,
        supportsCareWeek: supportsCareWeekRows(loop),
      },
    ];
  });
}

function buildJsonShapeGuide(structure, options) {
  const lines = [];
  const locked = lockedFieldNames(options);
  const richText = richTextVariableNames(structure);

  for (const name of editableVariableNames(structure, locked)) {
    const variable = (structure.variables ?? []).find((v) => v.name === name);
    const aiHint = variable?.aiConfig?.promptHint ? ` — ${variable.aiConfig.promptHint}` : "";
    const htmlHint = richText.has(name)
      ? ' (string, HTML — use <table><tr><th>/<td> for rubric or assessment tables)'
      : " (string)";
    lines.push(`- "${name}"${htmlHint}${aiHint}`);
  }

  for (const loop of editableLoops(structure, locked)) {
    const { minItems, maxItems } = getLoopArrayBounds(loop, options);
    const careWeekHint = loop.supportsCareWeek
      ? `; "${ROW_TYPE_FIELD}" must be "${NORMAL_ROW_TYPE}" or "${CARE_WEEK_ROW_TYPE}"`
      : "";
    const hint = loop.aiConfig?.promptHint ? ` — ${loop.aiConfig.promptHint}` : "";
    lines.push(
      `- "${loop.name}" (array of ${minItems === maxItems ? `${minItems}` : `${minItems}–${maxItems}`} objects; each object keys: ${loop.fields.map((f) => `"${typeof f === "string" ? f : f.name}"`).join(", ")}${careWeekHint})${hint}`,
    );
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
    const unique = loopFieldNames(loop);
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
    shape[name] = z.string();
  }

  for (const loop of editableLoops(structure, locked)) {
    if (!include(loop.name)) continue;
    const { minItems, maxItems } = getLoopArrayBounds(loop, options);
    const uniqueFields = loopFieldNames(loop);
    const rowShape = Object.fromEntries(
      uniqueFields.map((fieldName) => [
        fieldName,
        fieldName === ROW_TYPE_FIELD
          ? z.enum([NORMAL_ROW_TYPE, CARE_WEEK_ROW_TYPE])
          : z.string(),
      ]),
    );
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
    const uniqueFields = loopFieldNames(loop);
    const rawRows = Array.isArray(src[loop.name]) ? src[loop.name] : [];

    out[loop.name] = rawRows.map((row) => {
      const r =
        row && typeof row === "object" && !Array.isArray(row) ? row : {};
      const o = {};
      for (const f of uniqueFields) {
        const v = r[f];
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
  ROW_TYPE_FIELD,
  NORMAL_ROW_TYPE,
  CARE_WEEK_ROW_TYPE,
  buildGeminiResponseSchema,
  buildJsonShapeGuide,
  buildZodSchema,
  assertSchemaNotEmpty,
  coerceAiStringsFromStructure,
  getLoopArrayBounds,
  richTextVariableNames,
  isAiEnabledVariable,
  isAiEnabledLoop,
  editableLoopFields,
  isLoopFullyLocked,
  isOutcomeBearingLoop,
};
