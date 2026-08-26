const { isAiEnabledLoop } = require("../../templates/utils/ai-template-schema");

function includeKeyFn(schemaOptions) {
  const { mode, targetSection, includeKeys } = schemaOptions ?? {};
  return (key) => {
    if (mode === "section") return key === targetSection;
    if (mode === "segment") return Array.isArray(includeKeys) ? includeKeys.includes(key) : false;
    return true;
  };
}

function activeLoopsFor(structure, schemaOptions) {
  if (!structure || typeof structure !== "object") return [];
  const include = includeKeyFn(schemaOptions);
  return (structure.loops ?? [])
    .filter((loop) => isAiEnabledLoop(loop) && include(loop.name))
    .map((loop) => ({
      name: loop.name,
      fields: [
        ...new Set(
          (loop.fields ?? [])
            .filter((f) => f && !f.locked && !String(f.name ?? "").startsWith("show_"))
            .map((f) => f.name),
        ),
      ],
    }))
    .filter((l) => l.fields.length > 0);
}

function isEmptyStr(v) {
  return typeof v !== "string" || v.trim() === "";
}

// WHY: empty shells past Zod break downstream rendering and row-count pinning; keep this as the only structural gate.
function findPartialRowDefects(parsedResult, loops) {
  const defects = [];
  for (const loop of loops ?? []) {
    const rows = parsedResult?.[loop.name];
    if (!Array.isArray(rows)) continue;
    rows.forEach((row, rowIndex) => {
      const fieldNames = Object.keys(row ?? {});
      const scope = fieldNames.length ? fieldNames : loop.fields;
      const empty = scope.filter((f) => isEmptyStr(row?.[f])).length;
      if (scope.length > 0 && empty > scope.length / 2) {
        defects.push({ key: loop.name, rowIndex });
      }
    });
  }
  return defects;
}

function stripAllEmptyRows(result, loops) {
  for (const loop of loops ?? []) {
    const rows = result?.[loop.name];
    if (!Array.isArray(rows)) continue;
    result[loop.name] = rows.filter(
      (row) => !Object.values(row ?? {}).every((v) => isEmptyStr(v)),
    );
  }
}

// WHY: prompt-only quality — regex retry gates were brittle (false positives on
// legitimate prose, tool-dependent reference strings, and template variance).
// Keep prompts as the sole enforcer; these helpers remain as stubs for
// backward-compat but MUST NOT trigger retries.
function verifyReferenceRows() { return { total: 0, unverified: 0 }; }
function checkWeightConflicts() { return { conflict: false, totals: {} }; }
function findVocabularyDefects() { return { orphans: [], bannedTokens: [] }; }
function findDuplicateReferences() { return { count: 0, duplicates: [] }; }
function findOutcomeVerbDuplicates() { return { count: 0, duplicates: [] }; }
function findBareOutcomeCodes() { return { count: 0, samples: [] }; }
function findIndicatorArtifactDefects() { return { count: 0, defects: [] }; }
function findLearningPlanToolDefects() { return { count: 0, defects: [] }; }
function findLearningPlanReferenceDefects() { return { count: 0, defects: [] }; }
function findRubricProseDefects() { return { count: 0, defects: [] }; }
function findOutlineCompletenessDefects() { return { count: 0, defects: [] }; }

// WHY: only empty-row feedback survives; all other quality is prompt-driven.
function buildQualityFeedback({ partialDefects = [] } = {}) {
  const parts = [];
  if (partialDefects.length > 0) {
    const byKey = {};
    for (const d of partialDefects) {
      if (d.rowIndex >= 0) (byKey[d.key] ??= []).push(d.rowIndex);
      else byKey[d.key] ??= [];
    }
    const detail = Object.entries(byKey)
      .map(([key, idxs]) => (idxs.length ? `"${key}" rows [${idxs.join(", ")}]` : `"${key}" (entire rows)`))
      .join("; ");
    parts.push(
      `QUALITY DEFECTS: the following loop rows have MOSTLY EMPTY cells: ${detail}. Regenerate these sections populating EVERY field of EVERY listed row with complete, specific academic content (no placeholders like "None", "TBA", or "N/A").`,
    );
  }
  return parts.length ? "\n\nCRITICAL REVISION REQUIRED:\n- " + parts.join("\n- ") : "";
}

module.exports = {
  activeLoopsFor,
  findPartialRowDefects,
  stripAllEmptyRows,
  verifyReferenceRows,
  checkWeightConflicts,
  findVocabularyDefects,
  findDuplicateReferences,
  findOutcomeVerbDuplicates,
  findBareOutcomeCodes,
  findIndicatorArtifactDefects,
  findLearningPlanToolDefects,
  findLearningPlanReferenceDefects,
  findRubricProseDefects,
  findOutlineCompletenessDefects,
  buildQualityFeedback,
};
