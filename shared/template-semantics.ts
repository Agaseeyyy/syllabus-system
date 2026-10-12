// Labels and storage keys belong to the document. Roles describe behavior.
// Source ownership supplies defaults; it does not make syllabus content fixed.
export function isEditableAutofillField(field: { valueSource?: string; binding?: string }) {
  return field.valueSource === "course" || field.valueSource === "program" ||
    field.valueSource === "grading" || field.valueSource === "calendar";
}

export const TEMPLATE_SECTION_ROLES = [
  "generic", "learning_plan", "course_outcomes", "program_outcomes",
  "program_indicators", "curriculum_matrix", "alignment", "grading_system",
  "course_requirements", "references", "rubric", "cqi_measures",
] as const;

export const TEMPLATE_COLUMN_ROLES = [
  "generic", "week_range", "learning_content", "learning_outcome",
  "program_outcome", "program_indicator", "course_outcome", "outcome_indicator",
  "learning_activity", "assessment", "resources", "references",
  "care_week_flag", "grading_category", "grading_criteria",
  "grading_description", "grading_percentage", "requirement_period",
  "requirement_timeframe", "requirement_tasks",
] as const;

export type TemplateSemanticRole =
  | (typeof TEMPLATE_SECTION_ROLES)[number]
  | (typeof TEMPLATE_COLUMN_ROLES)[number];

export type TemplateSemanticMapping = {
  id: string;
  role: TemplateSemanticRole;
  confirmed: boolean;
};
