// The controlled vocabulary the analysis LLM must answer with for every
// variable, loop and loop field. Enums, not free text: consumers (schema
// bounds, care-week capability, metadata prefill, PO anchoring) branch on
// these keys instead of re-guessing from field names. Unknown bindings are
// dropped so a hallucinated key never silently steers a consumer.
const { TEMPLATE_COLUMN_ROLES } = require("@syllabus-system/shared");
const TEMPLATE_BINDINGS = new Set([
  ...TEMPLATE_COLUMN_ROLES.filter(role => role !== "generic"),
  // Scalar academic identity (macro + form pass)
  "course_title",
  "course_code",
  "degree_program",
  "credit_units",
  "course_description",
  "prerequisites",
  "semester",
  "academic_year",
  "references",
  "sdg_focus",
  "contact_hours_lec",
  "contact_hours_lab",
  "consultation_hours",
  "instructor_email",
  "sign_off",
  "program_chair_name",
  "program_chair_designation",
  "dean_name",
  "dean_designation",
  "grading_computation",
  // Loops (macro pass)
  "program_outcomes",
  "program_indicators",
  "course_outcomes",
  "constructive_alignment",
  "course_outline",
  "learning_plan",
  "course_requirements",
  "grading_system",
  "cqi_measures",
  // Loop fields
  "grading_category",
  "grading_criteria",
  "grading_description",
  "grading_percentage",
  "requirement_period",
  "requirement_timeframe",
  "requirement_tasks",
  "care_week_flag",
  // Author markers set by enrichment, never by the LLM
  "user_input",
  "unbound",
]);

function normalizeBinding(binding, slot) {
  const key = typeof binding === "string" ? binding.trim().toLowerCase() : "";
  if (!key) return undefined;
  // Dotted data bindings (course.instructors.names) resolve at fill time.
  if (key.includes(".")) return key;
  if (TEMPLATE_BINDINGS.has(key)) return key;
  logBindingFallback({ slot, fallbackUsed: `rejected_unknown_binding:${key}` });
  return undefined;
}

// Audit trail for every surviving name-pattern guess, per the convergence
// rule that fallbacks may only be deleted, never added.
function logBindingFallback({ slot, fallbackUsed }) {
  console.warn(`[templates.binding] ${JSON.stringify({ slot, fallbackUsed })}`);
}

// Canonical scalar bindings whose value comes from course records, not the
// model. Variables bound to these are autofilled and never AI-editable.
const COURSE_INFO_BINDINGS = new Set([
  "course_title",
  "course_code",
  "degree_program",
  "credit_units",
  "course_description",
  "prerequisites",
  "semester",
  "academic_year",
  "instructor_email",
  "contact_hours_lec",
  "contact_hours_lab",
  "consultation_hours",
  "sdg_focus",
]);

function isCareWeekFlagField(field) {
  if (field?.semantic?.confirmed) return field.semantic.role === "care_week_flag";
  return Boolean(field) && field.binding === "care_week_flag";
}

module.exports = {
  TEMPLATE_BINDINGS,
  COURSE_INFO_BINDINGS,
  normalizeBinding,
  logBindingFallback,
  isCareWeekFlagField,
};
