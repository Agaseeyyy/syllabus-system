function isTemplateControlField(name) {
  return String(name ?? "").startsWith("show_");
}

function getEditableContentFields(fields = []) {
  return fields.filter(
    (field) => !field.locked && !isTemplateControlField(field.name),
  );
}

function isTrueColumnHeaderRow(row) {
  if (!Array.isArray(row) || row.length === 0) return false;

  const nonEmpty = row
    .map((c) => String(c ?? "").trim())
    .filter((text) => text.length > 0);

  if (nonEmpty.length === 0) return false;

  // Single-cell rows spanning a wide table with long text are title banners, not column headers
  if (nonEmpty.length === 1 && nonEmpty[0].length > 40) return false;

  // Data rows typically contain multi-sentence paragraphs, narrative prose, or long descriptions
  const isDataLike = nonEmpty.some((text) => {
    if (text.length > 120) return true;
    if (/[.!?]\s+[A-Z]/.test(text) && text.length > 40) return true;
    return false;
  });

  if (isDataLike) return false;

  // Column header rows consist of concise labels (< 70 average characters per cell)
  const avgLen = nonEmpty.reduce((sum, t) => sum + t.length, 0) / nonEmpty.length;
  return avgLen <= 70;
}

module.exports = {
  getEditableContentFields,
  isTemplateControlField,
  isTrueColumnHeaderRow,
};
