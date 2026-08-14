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

  const hasSampleDataPatterns = nonEmpty.some((text) => {
    if (/^(PO|PI|CO|CI|PLO|CLO|LO)\s*\d+[\s.:]/i.test(text)) return true;
    if (/\(\d+(\.\d+)?\s*pts?\)/i.test(text)) return true;
    if (/\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(text)) return true;
    if (text.length > 50) return true;
    if (/[.!?]$/.test(text) && text.length > 25) return true;
    return false;
  });

  if (hasSampleDataPatterns) return false;

  const COLUMN_HEADER_KEYWORDS = [
    "week", "duration", "timeframe", "time frame", "period", "date", "day", "hours",
    "topic", "content", "subject", "module", "unit", "chapter", "area",
    "ilo", "dilo", "cilo", "learning outcome", "desired learning", "intended learning", "objective", "competency",
    "tla", "activity", "teaching", "method", "strategy", "pedagogy", "instruction",
    "assessment", "task", "eval", "examination", "quiz", "exam", "test", "deliverable", "output",
    "resource", "material", "reference", "textbook", "reading", "tool",
    "criteria", "criterion", "percentage", "weight", "grade", "mark", "score", "rating", "scale",
    "code", "description", "details", "component", "no", "num", "number", "type", "title", "name",
    "prepared", "reviewed", "approved", "sign", "signature", "grading period", "grade source",
  ];

  const headerKeywordMatches = nonEmpty.filter((text) => {
    const lower = text.toLowerCase();
    return COLUMN_HEADER_KEYWORDS.some((kw) => lower.includes(kw));
  });

  return headerKeywordMatches.length >= Math.max(1, Math.floor(nonEmpty.length / 2));
}

module.exports = {
  getEditableContentFields,
  isTemplateControlField,
  isTrueColumnHeaderRow,
};
