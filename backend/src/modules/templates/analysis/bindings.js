// The controlled vocabulary the analysis LLM must answer with for every
// variable, loop and loop field. Enums, not free text: consumers (schema
// bounds, care-week capability, metadata prefill, PO anchoring) branch on
// these keys instead of re-guessing from field names. Unknown bindings are
// dropped so a hallucinated key never silently steers a consumer.
const TEMPLATE_BINDINGS = new Set([
  // Scalar academic identity (macro + form pass)
  "course_title",
  "course_code",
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
  // Loops (macro pass)
  "program_outcomes",
  "course_outcomes",
  "constructive_alignment",
  "course_outline",
  "course_requirements",
  "grading_system",
  "cqi_measures",
  // Loop fields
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

// Binding-first, with the legacy "show_care_week" column-name guess kept as a
// logged fallback until templates are re-analyzed.
// Canonical scalar bindings whose value comes from course records, not the
// model. Variables bound to these are autofilled and never AI-editable.
const COURSE_INFO_BINDINGS = new Set([
  "course_title",
  "course_code",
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

function isCareWeekFlagField(field, loopName) {
  if (!field) return false;
  if (field.binding === "care_week_flag") return true;
  if (!field.binding && field.name === "show_care_week") {
    logBindingFallback({ slot: `${loopName ?? "?"}.${field.name}`, fallbackUsed: "care_week_field_name" });
    return true;
  }
  return false;
}

module.exports = {
  TEMPLATE_BINDINGS,
  COURSE_INFO_BINDINGS,
  normalizeBinding,
  logBindingFallback,
  isCareWeekFlagField,
};
