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
  const rowSpan = Number(loop.source?.rowSpan) || 0;
  const maxRows = Number.isFinite(Number(loop.maxRows)) ? Number(loop.maxRows) : Infinity;

  let count = isSingleRow ? 1 : Math.max(minRows, rowSpan || minRows);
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

module.exports = {
  buildPlaceholderContents,
};
