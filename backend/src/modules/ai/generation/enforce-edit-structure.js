"use strict";

// A refine is an in-place edit of existing sections. Row counts and numeric
// values (grading weights, percentages, weeks, credit units) are facts the
// model may not change — only the wording may. Models ignore prose guards and
// consolidate rows or recompute weights, so enforce the structure
// deterministically after generation, keyed off the same edit-run condition as
// the prompt (an instruction plus edited keys).
//
// Two cases:
//   - the model kept the row count: keep its reworded text, pin every numeric
//     field back to the source value by row index.
//   - the model changed the row count (merged/split/dropped rows): its rows can
//     no longer be trusted to line up with the source weights, so restore the
//     source rows verbatim. A refine that disobeys the structure returns the
//     section unchanged rather than corrupting label→weight pairs.

const NUMERICISH = /^[-+]?[\d,.]+%?$/;

function isNumericish(value) {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed !== "" && NUMERICISH.test(trimmed);
  }
  return false;
}

function cloneRows(rows) {
  return rows.map((row) => (row && typeof row === "object" && !Array.isArray(row) ? { ...row } : row));
}

function enforceEditRunStructure(suggestion, currentContents, includeKeys) {
  if (
    !suggestion || typeof suggestion !== "object" ||
    !currentContents || typeof currentContents !== "object"
  ) {
    return suggestion;
  }
  for (const key of includeKeys ?? []) {
    const base = currentContents[key];
    if (!Array.isArray(base) || base.length === 0) continue;
    const out = suggestion[key];
    if (!Array.isArray(out)) continue; // section dropped by the model: leave for existing repair

    if (out.length !== base.length) {
      suggestion[key] = cloneRows(base);
      continue;
    }

    for (let i = 0; i < base.length; i += 1) {
      const src = base[i];
      const dst = out[i];
      if (!src || !dst || typeof src !== "object" || typeof dst !== "object" || Array.isArray(dst)) continue;
      for (const [field, value] of Object.entries(src)) {
        if (isNumericish(value)) dst[field] = value;
      }
    }
  }
  return suggestion;
}

module.exports = { enforceEditRunStructure };
