// Preview contents: every user-facing value becomes a short "[<LABEL>]" marker. Long
// boilerplate wraps in narrow columns and inflates row heights, so the preview would
// page-break unlike the filled document. Identity comes from the compiled structure
// only, never from section names.

const CONTROL_FIELD_PREFIX = "show_";
const { isManagedField } = require("../structure/value-sources");
const { getGradingColumnRole, GRADING_ROW_LABELS, formatGradingCriteria } = require("@syllabus-system/shared");

function placeholderLabel(name, label) {
  const cleanLabel = String(label ?? "").trim();
  if (cleanLabel) return cleanLabel;
  return String(name ?? "FIELD")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\s-]+/g, " ")
    .trim();
}

function placeholderText(name, label) {
  return `[${placeholderLabel(name, label).toUpperCase()}]`;
}

function firstString(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") return value;
  }
  return null;
}

function placeholderLoopRows(loop, lockedRows, defaultRows) {
  if (loop.valueSource === "calendar") {
    const rows = loop.templateRows ?? loop.exampleRows ?? [];
    return rows.map(() => Object.fromEntries((loop.fields ?? []).map(field => [field.name,
      placeholderText(field.name, field.label),
    ])));
  }
  if (loop.binding === "grading_system" && loop.templateRows) {
    const fields = loop.fields ?? [];
    const hasDescriptions = fields.some(field => getGradingColumnRole(field) === "description");
    return loop.templateRows.map((row, index) => {
      const binding = loop.gradingRowBindings?.[index];
      const rowLabel = GRADING_ROW_LABELS[binding] ?? "Assessment";
      return Object.fromEntries(fields.map(field => {
        const detectedRole = getGradingColumnRole(field);
        const role = detectedRole === "criteria" && hasDescriptions
          ? "category"
          : detectedRole;
        if (role === "percentage" && binding && binding !== "template") {
          return [field.name, placeholderText(binding, `${rowLabel} percentage`)];
        }
        if (role === "category") {
          return [field.name, formatGradingCriteria(rowLabel, binding)];
        }
        if (role === "criteria") {
          return [field.name, formatGradingCriteria(binding === "total" ? "TOTAL" : `${rowLabel} (${placeholderText("description", "Description")})`, binding)];
        }
        if (role === "description") {
          return [field.name, binding === "total" ? "" : placeholderText(field.name, field.label)];
        }
        return [field.name, placeholderText(field.name, field.label)];
      }));
    });
  }
  if (isManagedField(loop)) {
    lockedRows = undefined;
    defaultRows = undefined;
  }
  const fields = (loop.fields ?? []).filter(
    (field) => !String(field.name ?? "").startsWith(CONTROL_FIELD_PREFIX),
  );
  if (fields.length === 0) return [];

  // Locked rows render verbatim; per-column locks read locked state first, then the seed.
  const lockedItems = Array.isArray(lockedRows) ? lockedRows : [];
  const seedItems = Array.isArray(defaultRows) ? defaultRows : [];

  const isSingleRow = loop.rendering?.rowMode === "single";
  const minRows = Math.max(Number(loop.minRows) || 1, 1);
  const isAnchored = (loop.fields ?? []).some((f) => f && f.locked);
  const rowSpan = Number(loop.source?.rowSpan) || 0;
  const maxRows = Number.isFinite(Number(loop.maxRows)) ? Number(loop.maxRows) : Infinity;

  // Mirrors buildSampleLoopRows' count policy. Anchored matrices bump to rowSpan so the
  // preview page-breaks like the filled table.
  let count = isSingleRow ? 1 : Math.max(minRows, lockedItems.length, 2);
  if (isAnchored && rowSpan > 0) count = Math.max(count, rowSpan);
  count = Math.min(Math.max(count, 1), Number.isFinite(maxRows) ? maxRows : count);

  const rows = [];
  for (let index = 0; index < count; index += 1) {
    const row = {};
    const lockedRow = lockedItems[index] ?? (lockedItems.length === 1 ? lockedItems[0] : null);
    for (const field of fields) {
      if (isManagedField(loop) || isManagedField(field) || field.valueSource === "choice") {
        row[field.name] = placeholderText(field.name, field.label);
        continue;
      }
      const lockedText =
        firstString(lockedRow?.[field.name]) ??
        (field.locked
          ? firstString(
              seedItems[index]?.[field.name],
              seedItems[0]?.[field.name],
              field.value,
              field.defaultValue,
            )
          : null);
      row[field.name] = lockedText ?? placeholderText(field.name, field.label);
    }
    rows.push(row);
  }
  return rows;
}

function buildPlaceholderContents(structure, lockedFields = {}, defaultFields = {}) {
  const contents = {};
  for (const variable of structure?.variables ?? []) {
    if (!variable?.name) continue;
    if (variable.binding === "grading_computation" && variable.gradingTemplate) {
      contents[variable.name] = variable.gradingTemplate.replace(/\{\{grading\.(\w+)\}\}/g, (_match, key) => placeholderText(key));
      continue;
    }
    if (isManagedField(variable) || variable.valueSource === "choice") {
      contents[variable.name] = placeholderText(variable.name, variable.label);
      continue;
    }
    // A locked variable shows its fixed text (lock first, then seed); the rest are placeholders.
    const lockedText =
      firstString(lockedFields?.[variable.name]) ??
      (variable.locked
        ? firstString(variable.value, variable.defaultValue, defaultFields?.[variable.name])
        : null);
    contents[variable.name] = lockedText ?? placeholderText(variable.name, variable.label);
  }
  for (const loop of structure?.loops ?? []) {
    contents[loop.name] = placeholderLoopRows(
      loop,
      lockedFields?.[loop.name],
      defaultFields?.[loop.name],
    );
  }
  return contents;
}

function isValueEmpty(val) {
  if (val === undefined || val === null) return true;
  if (typeof val === "string") {
    const str = val.trim();
    if (
      str === "" ||
      str === "<p></p>" ||
      str === "<p><br></p>" ||
      str === "<p><br/></p>" ||
      str === "<div></div>" ||
      str === "{}" ||
      str === "[]"
    ) {
      return true;
    }
    const plain = str.replace(/<[^>]+>/g, "").trim();
    return plain === "";
  }
  if (Array.isArray(val)) {
    return val.length === 0 || !val.some((row) => !isRowEmpty(row));
  }
  if (typeof val === "object") {
    return Object.keys(val).length === 0 || Object.values(val).every(isValueEmpty);
  }
  return false;
}

function isRowEmpty(row) {
  if (!row || typeof row !== "object") return true;
  return Object.entries(row).every(([k, v]) => {
    if (k.startsWith(CONTROL_FIELD_PREFIX) || k === "row_type") return true;
    return isValueEmpty(v);
  });
}

// Fills placeholders only when a whole group or table is empty, so partial content stays clean.
function fillEmptyWithPlaceholders(contents = {}, structure = {}) {
  const next = { ...(contents || {}) };

  const varGroups = new Map();
  for (const variable of structure?.variables ?? []) {
    if (!variable?.name) continue;
    const groupKey =
      variable.source?.sectionTitle ||
      variable.source?.blockId ||
      variable.name;
    if (!varGroups.has(groupKey)) {
      varGroups.set(groupKey, []);
    }
    varGroups.get(groupKey).push(variable);
  }

  for (const [, vars] of varGroups.entries()) {
    const isWholeGroupEmpty = vars.every((v) => isValueEmpty(next[v.name]));
    if (isWholeGroupEmpty) {
      for (const v of vars) {
        next[v.name] = placeholderText(v.name, v.label);
      }
    } else {
      for (const v of vars) {
        if (isValueEmpty(next[v.name])) {
          next[v.name] = "";
        }
      }
    }
  }

  for (const loop of structure?.loops ?? []) {
    if (!loop?.name) continue;
    const existing = next[loop.name];
    if (isValueEmpty(existing)) {
      next[loop.name] = placeholderLoopRows(loop);
    } else if (Array.isArray(existing)) {
      const fields = (loop.fields ?? []).filter(
        (f) => !String(f.name ?? "").startsWith(CONTROL_FIELD_PREFIX),
      );
      next[loop.name] = existing.map((row) => {
        if (!row || typeof row !== "object") return row;
        const completeRow = { ...row };
        for (const field of fields) {
          if (completeRow[field.name] === undefined || completeRow[field.name] === null) {
            completeRow[field.name] = "";
          }
        }
        return completeRow;
      });
    }
  }

  return next;
}

// A preview marker is "[LABEL]" with an upper-case label. Only that shape is a
// placeholder; prose brackets such as "[sic]" or a citation "[1]" stay intact.
const PLACEHOLDER_TOKEN_RE = /\[\s*([A-Z][A-Z0-9 &/().'_-]{0,60})\s*\]/g;

/**
 * Removes preview placeholders that survived into a rendered document (an empty
 * section can be submitted, and the public PDF must not expose "[WEEK]"). Only
 * used at the public-render boundary: staff exports keep the markers.
 *
 * @returns {{ contents: any, removed: number }}
 */
function stripUnresolvedPlaceholders(contents) {
  let removed = 0;
  const walk = value => {
    if (typeof value === "string") {
      return value.replace(PLACEHOLDER_TOKEN_RE, () => {
        removed += 1;
        return "";
      });
    }
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, walk(entry)]));
    }
    return value;
  };
  const next = walk(contents);
  return { contents: next, removed };
}

module.exports = {
  buildPlaceholderContents,
  fillEmptyWithPlaceholders,
  stripUnresolvedPlaceholders,
};

