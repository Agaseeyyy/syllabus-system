import type {
  CourseOutcomeItem,
  SyllabusLoopRow,
  TemplateField,
  TemplateLoop,
  TemplateStructure,
} from "@/shared/types/syllabus";

function findFields(loop: TemplateLoop) {
  const fields = loop.fields ?? [];
  const codeField = fields.find((field) => /^(code|co_?code|outcome_?code)$/i.test(field.name));
  const outcomeField =
    fields.find((field) => field.binding === "course_outcomes" && field !== codeField) ??
    fields.find(
      (field) => /description|statement|outcome/i.test(field.name) && field !== codeField,
    ) ??
    fields.find((field) => field !== codeField && field.locked !== true) ??
    codeField;
  return { fields, codeField, outcomeField };
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatCell(value: string, field: TemplateField) {
  return field.richText ? `<p>${escapeHtml(value)}</p>` : value;
}

export function normalizeCourseOutcomeText(value: unknown) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(?:39|x27);/gi, "'")
    .replace(/^\s*CO\s*\d+\s*:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function findCourseOutcomeLoop(structure: TemplateStructure) {
  return (structure.loops ?? []).find(
    (loop) => loop.binding === "course_outcomes" || loop.semantic?.role === "course_outcomes",
  );
}

export function buildCourseOutcomeRows({
  loop,
  items,
}: {
  loop: TemplateLoop;
  items: CourseOutcomeItem[];
}): SyllabusLoopRow[] {
  const { fields, codeField, outcomeField } = findFields(loop);
  if (!outcomeField) {
    throw new Error("This template's Course Outcomes section could not be mapped.");
  }
  return items.map((item, index) => {
    const row = Object.fromEntries(fields.map((field) => [field.name, ""])) as SyllabusLoopRow;
    const code = `CO${index + 1}`;
    if (codeField && codeField !== outcomeField) {
      row[codeField.name] = formatCell(code, codeField);
      row[outcomeField.name] = formatCell(item.text, outcomeField);
    } else {
      // Match the PO/PI managed-value flow: combined outcome cells carry HTML
      // even when an older template omitted its richText flag. Both the grid
      // editor and DOCX builder already parse tag-bearing cell values.
      row[outcomeField.name] = `<p><strong>${escapeHtml(code)}:</strong> ${escapeHtml(item.text)}</p>`;
    }
    return row;
  });
}

export function countUnlistedCourseOutcomeRows({
  loop,
  rows,
  items,
}: {
  loop: TemplateLoop;
  rows: SyllabusLoopRow[];
  items: CourseOutcomeItem[];
}) {
  const { outcomeField } = findFields(loop);
  if (!outcomeField) return 0;
  const listed = new Set(items.map((item) => normalizeCourseOutcomeText(item.text)));
  return rows.filter((row) => {
    const text = normalizeCourseOutcomeText(row[outcomeField.name]);
    return Boolean(text) && !listed.has(text);
  }).length;
}

export function findSelectedCourseOutcomeIds({
  loop,
  rows,
  items,
}: {
  loop: TemplateLoop;
  rows: SyllabusLoopRow[];
  items: CourseOutcomeItem[];
}) {
  const { outcomeField } = findFields(loop);
  if (!outcomeField) return [];
  const idsByText = new Map(
    items.map((item) => [normalizeCourseOutcomeText(item.text), item.id]),
  );
  return rows.flatMap((row) => {
    const id = idsByText.get(normalizeCourseOutcomeText(row[outcomeField.name]));
    return id ? [id] : [];
  });
}
