"use strict";

// Phase 2 — catalog-assisted citation planning on the single-call fill/segment
// route. Full/auto drafts already let the block draft propose source bindings
// while it writes; this module applies the SAME eligibility contract to a
// learning-plan-scoped `includeKeys` run. It only decides eligibility, transport
// and fallback — the planner, judge, caps and rescue chain stay untouched.
//
// Kill switch: AI_ASSISTED_FILL, default FALSE. When it is off, ai.service.js
// passes exactly the same arguments as before and emits nothing new.

const { learningPlanColumnRoles } = require("../../templates");

function assistedFillEnabled(env = process.env) {
  return String(env.AI_ASSISTED_FILL ?? "").trim().toLowerCase() === "true";
}

/**
 * The assisted gate for a single-call fill/segment run. Mirrors the full/auto
 * conditions in generate-chunked.js: a learning plan is in scope and mapped,
 * lookup tools/subject exist, and no instructor book selection changes writer
 * ownership. A `result` (post-generation) additionally requires real rows.
 *
 * @returns {{eligible: boolean, reason: string, planKeys?: string[]}}
 */
function resolveAssistedFillEligibility({
  env = process.env,
  mode = null,
  includeKeys = null,
  selectedGenerationKeys = null,
  structure = null,
  result = null,
  tools = null,
  lookupSubject = null,
  exclusiveBooks = false,
  priorityBookIds = [],
  useSectionSplit = false,
  wholeFullGeneration = false,
  coordinatedGeneration = false,
} = {}) {
  const ineligible = (reason) => ({ eligible: false, reason });
  if (!assistedFillEnabled(env)) return ineligible("kill_switch_off");
  // Chunked full/auto already owns its own assisted path; never double-plan.
  if (mode === "full" || wholeFullGeneration || coordinatedGeneration) return ineligible("chunked_route");
  // The split pass builds per-section schemas directly — it cannot carry the
  // internal annotation payload. It keeps the legacy citation path.
  if (useSectionSplit) return ineligible("split_route");
  if (exclusiveBooks || (Array.isArray(priorityBookIds) && priorityBookIds.length)) return ineligible("book_selection");
  if (!tools?.lookupBook || !lookupSubject) return ineligible("lookup_unavailable");

  const keys = Array.isArray(selectedGenerationKeys) ? selectedGenerationKeys : Array.isArray(includeKeys) ? includeKeys : [];
  const plans = (structure?.loops ?? []).filter((loop) =>
    loop?.semantic?.confirmed === true && loop.semantic.role === "learning_plan" && keys.includes(loop.name));
  if (!plans.length) return ineligible("learning_plan_not_in_scope");
  // A citation plan/schedule exists only when the week, topic and references
  // columns are mapped; rows are checked below once generation has produced
  // them. Non-LP sections are never considered.
  const mapped = plans.filter((loop) => {
    const columns = learningPlanColumnRoles(loop);
    const fields = loop.fields ?? [];
    return columns.weekField && columns.topicField && columns.referencesField &&
      [columns.weekField, columns.topicField, columns.referencesField].every(name => fields.some(field => field.name === name));
  });
  if (!mapped.length) return ineligible("no_citation_plan");
  const withRows = result
    ? mapped.filter(loop => Array.isArray(result[loop.name]) && result[loop.name].length > 0)
    : mapped;
  if (!withRows.length) return ineligible("plan_rows_missing");
  return { eligible: true, reason: "eligible", planKeys: withRows.map(loop => loop.name) };
}

/**
 * Honest one-line notice when the flag is on but this fill/segment run never
 * qualified for assistance. Nothing is emitted with the flag off (byte-inert).
 */
function announceAssistedFillDecision({ env = process.env, mode = null, eligibility, onEvent = null }) {
  if (!assistedFillEnabled(env) || mode === "full" || eligibility?.eligible) return false;
  try {
    onEvent?.("assisted_fill_skipped", `Assisted learning-plan citation planning was not applicable (${eligibility?.reason ?? "ineligible"}); the legacy post-hoc citation sweep remains active for this run.`);
    return true;
  } catch (_) { return false; }
}

/** Which generation attempt owns the annotation payload in the shipped rows. */
function chooseAnnotationPass(passes) {
  if (!Array.isArray(passes) || !passes.length) return { present: false, value: undefined };
  const lastPresent = [...passes].reverse().find(pass => pass?.present === true);
  return lastPresent ?? passes[0];
}

/** Honest transport state for the planner's proposal-first rounds. */
function annotationTransportFor({ present = false, error = null } = {}, lookupCount = 0) {
  if (error) return "malformed";
  if (!present) return lookupCount > 0 ? "absent" : "not_solicited";
  return "ok";
}

/**
 * Run assisted planning on a CLONE of the generated result. If anything in the
 * assisted stage fails (planner error, provider rejection, bad transport),
 * re-run the unchanged legacy post-hoc path on the pristine result with a fresh
 * assessment budget. The generation run never fails because assistance was
 * unavailable, and the fallback is announced with an honest event.
 *
 * @returns {Promise<{assisted: boolean, result: object, fallbackReason?: string}>}
 */
async function runAssistedFillPlanWithFallback({
  result,
  structure,
  baseArgs,
  assistedArgs,
  planner,
  onEvent = null,
  makeAssessmentRun = null,
  clone = null,
}) {
  const copy = clone ?? ((value) => structuredClone(value));
  const planned = copy(result);
  try {
    await planner(planned, structure, { ...baseArgs, ...assistedArgs, catalogAssisted: true });
    return { assisted: true, result: planned };
  } catch (error) {
    const reason = String(error?.message ?? error).replace(/[\r\n]+/g, " ").slice(0, 240);
    try {
      onEvent?.("assisted_fill_fallback", `Assisted learning-plan citation planning was unavailable (${reason}); the legacy post-hoc citation sweep was used for this run. Generated content was preserved.`);
    } catch (_) {}
    const legacy = copy(result);
    const fallbackArgs = { ...baseArgs, catalogAssisted: false, citationPlans: new Map() };
    if (makeAssessmentRun) fallbackArgs.assessmentRun = makeAssessmentRun();
    await planner(legacy, structure, fallbackArgs);
    return { assisted: false, result: legacy, fallbackReason: reason };
  }
}

module.exports = {
  assistedFillEnabled,
  resolveAssistedFillEligibility,
  announceAssistedFillDecision,
  chooseAnnotationPass,
  annotationTransportFor,
  runAssistedFillPlanWithFallback,
};
