// Generic placeholder contents for template previews. Every user-facing
// value becomes "[INSERT YOUR <LABEL> HERE]" so faculty can see exactly
// which parts of the document they are expected to author.
//
// Identity is derived purely from the compiled structure (labels/name),
// never from section names, so any future template works unchanged.

const CONTROL_FIELD_PREFIX = "show_";

function placeholderLabel(name, label) {
  const cleanLabel = String(label ?? "").trim();
  if (cleanLabel) return cleanLabel;
  return String(name ?? "FIELD")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\s-]+/g, " ")
    .trim();
}

function placeholderText(name, label) {
  return `[INSERT YOUR ${placeholderLabel(name, label).toUpperCase()} HERE]`;
}

function placeholderLoopRows(loop) {
  const fields = (loop.fields ?? []).filter(
    (field) => !String(field.name ?? "").startsWith(CONTROL_FIELD_PREFIX),
  );
  if (fields.length === 0) return [];

  const isSingleRow = loop.rendering?.rowMode === "single";
  const minRows = Math.max(Number(loop.minRows) || 1, 1);
  const isAnchored = (loop.fields ?? []).some((f) => f && f.locked);
  const rowSpan = Number(loop.source?.rowSpan) || 0;
  const maxRows = Number.isFinite(Number(loop.maxRows)) ? Number(loop.maxRows) : Infinity;

  let count = isSingleRow
    ? 1
    : isAnchored && rowSpan > 0
      ? Math.max(minRows, rowSpan)
      : Math.min(Math.max(minRows, 4), 6);
  count = Math.min(Math.max(count, 1), Number.isFinite(maxRows) ? maxRows : count);

  const rows = [];
  for (let index = 0; index < count; index += 1) {
    const row = {};
    for (const field of fields) {
      row[field.name] = placeholderText(field.name, field.label);
    }
    rows.push(row);
  }
  return rows;
}

function buildPlaceholderContents(structure) {
  const contents = {};
  for (const variable of structure?.variables ?? []) {
    contents[variable.name] = placeholderText(variable.name, variable.label);
  }
  for (const loop of structure?.loops ?? []) {
    contents[loop.name] = placeholderLoopRows(loop);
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

/**
 * Merges contents with placeholder text for any unauthored or empty fields.
 * Preserves user-authored values and populates empty ones with "[INSERT YOUR <LABEL> HERE]".
 */
function fillEmptyWithPlaceholders(contents = {}, structure = {}) {
  const next = { ...(contents || {}) };

  // Variables
  for (const variable of structure?.variables ?? []) {
    if (!variable?.name) continue;
    if (isValueEmpty(next[variable.name])) {
      next[variable.name] = placeholderText(variable.name, variable.label);
    }
  }

  // Loops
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
          if (isValueEmpty(completeRow[field.name])) {
            completeRow[field.name] = placeholderText(field.name, field.label);
          }
        }
        return completeRow;
      });
    }
  }

  return next;
}

module.exports = {
  buildPlaceholderContents,
  fillEmptyWithPlaceholders,
  placeholderText,
  placeholderLabel,
};
