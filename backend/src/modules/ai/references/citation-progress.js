"use strict";

// Observability-only progress reporter for the single-call citation phase.
// It rides the SAME job-progress channel full generation already uses (the
// controller writes onProgress into jobStore; the UI polls the job every 2s).
// No SSE transport, no planner input, no decision, no cap and no output is
// touched: the reporter only describes work that has already happened.
//
// Invariants handed to ProcessingStepProgress (frontend):
//   - `done` is always an ordered prefix of `steps`
//   - `total === steps.length`
//   - exactly one active step at `done.length` (or none when all are done)
//   - at most one emit per ~1s, plus the phase-open/phase-close emits
//   - no emits after finish()

const STAGE_SECTION = "section";
const STAGE_PLANNING = "Planning citations";
const STAGE_SEARCHING = "Searching catalog";
const STAGE_FINALIZING = "Finalizing references";
const STAGE_LABELS = [STAGE_SECTION, STAGE_PLANNING, STAGE_SEARCHING, STAGE_FINALIZING];
const MIN_EMIT_INTERVAL_MS = 1000;

// Read per call — never cached across runs. Only an explicit "false" disables;
// an unset flag means the fix is on.
function citationProgressEnabled(env = process.env) {
  return String(env.AI_CITATION_PROGRESS ?? "").toLowerCase() !== "false";
}

function createCitationProgressReporter(onProgress, env = process.env) {
  if (typeof onProgress !== "function" || !citationProgressEnabled(env)) return null;

  let weeks = [];
  let resolved = new Set();
  let started = false;
  let finished = false;
  let lastEmitAt = 0;
  let lastKey = null;

  const snapshot = () => {
    const steps = [STAGE_SECTION, STAGE_PLANNING, STAGE_SEARCHING, ...weeks, STAGE_FINALIZING];
    let index = 0;
    while (index < steps.length && resolved.has(steps[index])) index += 1;
    return { steps, done: steps.slice(0, index), current: steps[index] ?? null, total: steps.length };
  };

  const emit = (force = false) => {
    if (!started || (finished && !force)) return false;
    const progress = snapshot();
    const key = `${progress.done.length}\u0000${progress.steps.join("\u0000")}`;
    if (key === lastKey) return false;
    const now = Date.now();
    if (!force && lastEmitAt && now - lastEmitAt < MIN_EMIT_INTERVAL_MS) return false;
    lastKey = key;
    lastEmitAt = now;
    try { onProgress(progress); } catch (_) { /* observability can never fail a run */ }
    return true;
  };

  const addResolved = values => {
    for (const value of Array.isArray(values) ? values : [values]) {
      const label = String(value ?? "").trim();
      if (label) resolved.add(label);
    }
  };

  // Callable so it can be threaded through an `onProgress` option unchanged;
  // planner code uses the semantic methods below.
  const reporter = () => emit();

  reporter.start = () => {
    if (finished) return;
    started = true;
    resolved.add(STAGE_SECTION);
    emit(true);
  };

  reporter.setWeeks = (labels, resolvedLabels = []) => {
    if (!started) return;
    const unique = [];
    for (const label of Array.isArray(labels) ? labels : []) {
      const text = String(label ?? "").trim();
      if (text && !STAGE_LABELS.includes(text) && !unique.includes(text)) unique.push(text);
    }
    weeks = unique;
    addResolved(resolvedLabels);
    // A second learning-plan loop starts a fresh planning cycle on the same
    // reporter; allow it to reopen after the previous loop's finish().
    finished = false;
    emit();
  };

  reporter.planningDone = () => {
    if (!started || finished) return;
    addResolved(STAGE_PLANNING);
    // A stage transition is structural (not a repeated tick), so it is worth
    // one emit: the UI then shows "Searching catalog" for the whole search
    // phase instead of leaving "Planning citations" active for tens of seconds.
    emit(true);
  };

  reporter.weekDone = label => {
    if (!started || finished) return;
    // A resolved week means its catalog search is over; the coarse searching
    // stage yields to the per-week steps that carry the remaining detail.
    addResolved([STAGE_SEARCHING, label]);
    emit();
  };

  reporter.allWeeksDone = labels => {
    if (!started || finished) return;
    addResolved(STAGE_SEARCHING);
    addResolved(labels);
    emit();
  };

  reporter.finish = labels => {
    if (!started || finished) return;
    addResolved(STAGE_SEARCHING);
    addResolved(labels);
    finished = true;
    emit(true);
  };

  return reporter;
}

module.exports = { createCitationProgressReporter, citationProgressEnabled, MIN_EMIT_INTERVAL_MS,
  CITATION_STAGES: { section: STAGE_SECTION, planning: STAGE_PLANNING, searching: STAGE_SEARCHING, finalizing: STAGE_FINALIZING } };
