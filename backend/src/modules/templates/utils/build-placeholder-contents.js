// Generic placeholder contents for template previews. Every user-facing
// value becomes "[<LABEL>]" so faculty can see exactly which parts of the
// document they are expected to author. The marker is deliberately short:
// long "INSERT YOUR ... HERE" boilerplate wraps to 2-3 lines in narrow
// table columns, inflating row heights 2-3x versus real content — the
// preview then page-breaks nothing like the filled document it stands in
// for (measured: the squished PERCENTA-GE cells and split rows came from
// marker length, not layout).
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
  return `[${placeholderLabel(name, label).toUpperCase()}]`;
}

function firstString(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") return value;
  }
  return null;
}

function placeholderLoopRows(loop, lockedRows, defaultRows) {
  const fields = (loop.fields ?? []).filter(
    (field) => !String(field.name ?? "").startsWith(CONTROL_FIELD_PREFIX),
  );
  if (fields.length === 0) return [];

  // Locked rows are the user's fixed table content (e.g. a locked grading
  // scheme); they render verbatim. Per-column locks take their text from the
  // locked state first, then the analyze-time seed on the loop field.
  const lockedItems = Array.isArray(lockedRows) ? lockedRows : [];
  const seedItems = Array.isArray(defaultRows) ? defaultRows : [];

  const isSingleRow = loop.rendering?.rowMode === "single";
  const minRows = Math.max(Number(loop.minRows) || 1, 1);
  const isAnchored = (loop.fields ?? []).some((f) => f && f.locked);
  const rowSpan = Number(loop.source?.rowSpan) || 0;
  const maxRows = Number.isFinite(Number(loop.maxRows)) ? Number(loop.maxRows) : Infinity;

  // Mirrors buildSampleLoopRows' count policy as far as placeholder rows can:
  // minRows floor, maxRows clamp, and anchored (rowSpan-carrying) matrices
  // bumped to their full span. Unlike sample, placeholders never synthesize an
  // unsplit 24-row matrix — derivation always emits split halves with rowSpan
  // set, so bumping to rowSpan reproduces the filled geometry. The preview
  // must match the filled table's height or it page-breaks where the filled
  // document never reaches (measured: 4-6 default rows made the VII table
  // split 3+1 across pages while the filled 2-row table fit whole).
  let count = isSingleRow ? 1 : Math.max(minRows, lockedItems.length, 2);
  if (isAnchored && rowSpan > 0) count = Math.max(count, rowSpan);
  count = Math.min(Math.max(count, 1), Number.isFinite(maxRows) ? maxRows : count);

  const rows = [];
  for (let index = 0; index < count; index += 1) {
    const row = {};
    const lockedRow = lockedItems[index] ?? (lockedItems.length === 1 ? lockedItems[0] : null);
    for (const field of fields) {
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
    // A locked variable shows its fixed text (explicit lock first, then the
    // analyze-time seed); everything else is a [LABEL] placeholder.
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

/**
 * Merges contents with placeholder text for previewing syllabi.
 * Only displays placeholder text when the ENTIRE table or grouped field section is empty,
 * so instructors can easily recognize which whole sections are unauthored without
 * injecting noisy placeholder text into partially filled tables/sections.
 */
function fillEmptyWithPlaceholders(contents = {}, structure = {}) {
  const next = { ...(contents || {}) };

  // 1. Group variables by sectionTitle / table block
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

  // 2. Process each variable group
  for (const [, vars] of varGroups.entries()) {
    const isWholeGroupEmpty = vars.every((v) => isValueEmpty(next[v.name]));
    if (isWholeGroupEmpty) {
      // Entire grouped section is empty -> display placeholders for the whole group
      for (const v of vars) {
        next[v.name] = placeholderText(v.name, v.label);
      }
    } else {
      // Partial content exists in this group -> do not inject placeholder text into remaining empty fields
      for (const v of vars) {
        if (isValueEmpty(next[v.name])) {
          next[v.name] = "";
        }
      }
    }
  }

  // 3. Process loops (tables)
  for (const loop of structure?.loops ?? []) {
    if (!loop?.name) continue;
    const existing = next[loop.name];
    if (isValueEmpty(existing)) {
      // Entire table is empty -> display placeholder rows for the whole table
      next[loop.name] = placeholderLoopRows(loop);
    } else if (Array.isArray(existing)) {
      // User authored rows in this table -> preserve user's rows without injecting noisy cell placeholders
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

module.exports = {
  buildPlaceholderContents,
  fillEmptyWithPlaceholders,
};

