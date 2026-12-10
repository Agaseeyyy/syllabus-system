import { removeSdgMarkers } from "./sdg-annotations.js";
// Labels and storage keys belong to the document. Roles describe behavior.
export const COURSE_SDG_SELECTION = "_courseSdgs";
export const COURSE_SDG_IDS = "_courseSdgIds";
export const TOPIC_ROW_ID = "_rowId";
export const TOPIC_SDG_IDS = "_sdgIds";
export const SDG_FOCUS_ATTRIBUTE = "data-sdg-focus";
export const TOPIC_SDG_MAPPING = "_sdgMapping";
export const COURSE_SDG_MAPPING = "_courseSdgMapping";

export function formatSdgLabel(id: string, label: string) {
  const number = id.slice(3);
  const prefix = `SDG ${number}: `;
  return `(${number}) ${label.startsWith(prefix) ? label.slice(prefix.length) : label}`;
}

export function renderTopicSdgAnnotation(labels: string[]) {
  return labels.length ? `<p ${SDG_FOCUS_ATTRIBUTE}="true"><strong>SDG Focus:</strong><br>${labels.join("; ")}</p>` : "";
}

export function readSdgIds(value: unknown): string[] {
  try {
    const ids = typeof value === "string" ? JSON.parse(value) : value;
    return Array.isArray(ids) && ids.every(id => typeof id === "string") ? ids : [];
  } catch { return []; }
}

export function removeTopicSdgAnnotation(value: string) {
  // Rebuild path only: drop the SDG focus/span so the footer can be rebuilt,
  // leaving GAD/AI highlight wrappers untouched. Comparison/hash/guard
  // callers use removeMarkedSdgAnnotation (strip-all) from sdg-annotations.
  return removeSdgMarkers(value);
}

export function getTopicContentField<T extends { semantic?: { role?: string; id?: string; confirmed?: boolean } }>(
  loop: { semantic?: { role?: string; confirmed?: boolean }; topicSdgFieldId?: string | null; fields?: T[] },
) {
  if (loop.semantic?.role !== "learning_plan" || !loop.semantic.confirmed || loop.topicSdgFieldId === null) return undefined;
  const fields = (loop.fields ?? []).filter(field => field.semantic?.confirmed &&
    field.semantic.role === "learning_content" &&
    (loop.topicSdgFieldId === undefined || field.semantic.id === loop.topicSdgFieldId));
  return fields.length === 1 ? fields[0] : undefined;
}

export function isEditableAutofillField(field: { valueSource?: string; binding?: string }) {
  return field.valueSource === "course" && field.binding === "course_description";
}

// Human editing of an autofill default does not authorize AI to replace it.
export function isAiEditableTemplateField(
  field: { name: string; locked?: boolean; valueSource?: string; binding?: string; aiConfig?: { enabled?: boolean } },
  loop?: { valueSource?: string },
) {
  if (field.locked || field.aiConfig?.enabled === false || field.name.startsWith("_") ||
    field.name.startsWith("show_") || field.binding === "care_week_flag") return false;
  if (field.valueSource && field.valueSource !== "user") return false;
  if (["template", "choice"].includes(loop?.valueSource ?? "")) return false;
  // A managed table can contain explicitly user-authored columns. Ownership
  // of neighboring cells must not remove those columns' AI edit permission.
  if (["course", "grading"].includes(loop?.valueSource ?? "") && field.valueSource !== "user") return false;
  if (loop?.valueSource === "program" && ["program_outcomes", "program_indicators"].includes(field.binding ?? "")) return false;
  return true;
}

/**
 * Annotation eligibility is deliberately NOT the AI-generation rule: a field the
 * model may not rewrite can still be worth highlighting (a course-filled
 * description, a template-filled outcome body). Prose sources are accepted;
 * signatures, names, dates and pure controls never are, because a highlight on a
 * signatory line is noise.
 */
// Token match, not substring: `dean_name`, `signature_date` and `sign_date` are
// identity fields, while prose such as "name the concept" must not be caught by
// the word "name" appearing inside it. An identity word only disqualifies a field
// when it is the LAST token (`dean_name`, `approval_date`) or, in a two-token
// key, the first (`date_signed`, `signature_date`).
const ANNOTATION_IDENTITY_TOKENS = new Set([
  "name", "date", "dated", "signed", "signature", "signatory", "signatories",
]);
// A signatory block is a signature line even when the key is `prepared_by`.
const ANNOTATION_SIGNATORY_TOKENS = new Set([
  "prepared", "noted", "approved", "checked", "reviewed", "recommended",
]);
// Pure metadata labels never read as prose, so a highlight there is noise.
const ANNOTATION_METADATA_NAMES = new Set([
  "course_code", "course_title", "semester", "academic_year", "year_level",
  "section", "room", "schedule", "units", "credits", "prerequisites",
  "course_type", "lecture_hours", "lab_hours", "term",
]);
const ANNOTATION_PROSE_SOURCES = new Set(["user", "course", "template", "grading", "program"]);

function tokensOf(value: string): string[] {
  return value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

function looksLikeIdentity(value: string, { firstTokenToo }: { firstTokenToo: boolean }): boolean {
  const tokens = tokensOf(value);
  if (tokens.length === 0) return false;
  if (ANNOTATION_IDENTITY_TOKENS.has(tokens[tokens.length - 1])) return true;
  return firstTokenToo && tokens.length <= 2 && ANNOTATION_IDENTITY_TOKENS.has(tokens[0]);
}

function isIdentityField(name: string, label: string): boolean {
  // A key is an identifier, so a leading `date_`/`signature_` disqualifies it.
  if (looksLikeIdentity(name, { firstTokenToo: true })) return true;
  // A label is prose: only its LAST word can mark the whole field as identity,
  // which keeps "Name the concept" eligible.
  if (looksLikeIdentity(label, { firstTokenToo: false })) return true;
  const tokens = tokensOf(name);
  return tokens.length === 2 && ANNOTATION_SIGNATORY_TOKENS.has(tokens[0]) && tokens[1] === "by";
}

export function isAnnotationEligibleTemplateField(
  field: {
    name?: string;
    label?: string;
    locked?: boolean;
    valueSource?: string;
    binding?: string;
    source?: { signatoryRole?: string };
    semantic?: { role?: string };
  },
  loop?: { valueSource?: string; semantic?: { role?: string } },
): boolean {
  const name = String(field?.name ?? "");
  const label = String(field?.label ?? "");
  if (!name || name.startsWith("_") || name.startsWith("show_")) return false;
  if (ANNOTATION_METADATA_NAMES.has(name)) return false;
  // Identity and date fields are never prose, whatever the template calls them.
  if (isIdentityField(name, label)) return false;
  // A references COLUMN inside a normal loop is a citation list, not prose. A
  // references VARIABLE (no loop) is a citation list the prompt may mark when a
  // citation is gender-related.
  if (loop && String(field?.semantic?.role ?? "") === "references") return false;
  // Units the reference syllabus never marks: teaching/learning activities,
  // assessment tasks, the week/time frame, CARE flags and rubric cells.
  const EXCLUDED_ROLES = new Set(["learning_activity", "assessment", "week_range", "care_week_flag", "rubric"]);
  if (EXCLUDED_ROLES.has(String(field?.semantic?.role ?? ""))) return false;
  if (String(loop?.semantic?.role ?? "") === "rubric") return false;
  // Locking is an editing rule, not a marking rule: annotation is read-only
  // tagging, so a locked program outcome or seeded calendar row is still prose.
  if (field?.binding === "sign_off" || field?.source?.signatoryRole) return false;
  if (/\b(signature|signatory)\b/i.test(String(field?.label ?? ""))) return false;
  if (field?.valueSource && !ANNOTATION_PROSE_SOURCES.has(field.valueSource)) return false;
  const loopSource = String(loop?.valueSource ?? "");
  // Only dropdowns are excluded: calendar-sourced loops can hold prose cells.
  if (loopSource === "choice") return false;
  // Alignment and program-outcome matrices are prose even when program-owned.
  return true;
}

export const TEMPLATE_SECTION_ROLES = [
  "generic", "learning_plan", "course_outline", "course_outcomes", "program_outcomes",
  "program_indicators", "program_matrix", "alignment", "grading_system",
  "course_requirements", "references", "rubric", "cqi_measures",
] as const;

export const TEMPLATE_COLUMN_ROLES = [
  "generic", "week_range", "learning_content", "learning_outcome",
  "program_outcome", "program_indicator", "course_outcome", "outcome_indicator", "outcome_code",
  "core_value", "institutional_learning_outcome", "program_educational_objective",
  "learning_activity", "assessment", "resources", "references",
  "care_week_flag", "grading_category", "grading_criteria",
  "grading_description", "grading_percentage", "requirement_period",
  "requirement_timeframe", "requirement_tasks",
] as const;

const TEMPLATE_COLUMN_DEFAULTS: Record<string, { binding: string; valueSource: "template" | "program" | "user"; locked: boolean } | undefined> = {
  core_value: { binding: "user_input", valueSource: "template", locked: true },
  institutional_learning_outcome: { binding: "user_input", valueSource: "template", locked: true },
  program_educational_objective: { binding: "user_input", valueSource: "template", locked: true },
  program_outcome: { binding: "program_outcomes", valueSource: "program", locked: false },
  program_indicator: { binding: "program_indicators", valueSource: "program", locked: false },
  course_outcome: { binding: "course_outcomes", valueSource: "user", locked: false },
};

export function getTemplateColumnDefaults(role?: string) {
  return role ? TEMPLATE_COLUMN_DEFAULTS[role] : undefined;
}

export type TemplateSemanticRole =
  | (typeof TEMPLATE_SECTION_ROLES)[number]
  | (typeof TEMPLATE_COLUMN_ROLES)[number];

export type TemplateSemanticMapping = {
  id: string;
  role: TemplateSemanticRole;
  confirmed: boolean;
};
