"use strict";

// §138 Phase 1 — route-agnostic adaptive citation-rescue policy.
// Pure/deterministic (backend/AGENTS.md): no I/O, no server imports, no side
// effects. It never decides what to generate or which citations are admissible;
// it only decides WHETHER the shared rescue chain runs and HOW LONG it may
// spend. Judge criteria, caps, CARE/Week-17, §106 and additivity are untouched.

const DEFAULT_TOTAL_BUDGET_MS = 45000;
const RELAXED_TRIGGER_FRACTION = 0.8;
const POLICY_ADAPTIVE = "adaptive";
const POLICY_LEGACY = "legacy";

function policyMode(value = process.env.CITATION_RESCUE_POLICY) {
  return String(value ?? "adaptive").toLowerCase() === POLICY_LEGACY ? POLICY_LEGACY : POLICY_ADAPTIVE;
}

function totalBudgetMs(value = process.env.CITATION_RESCUE_TOTAL_BUDGET_MS) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_TOTAL_BUDGET_MS;
}

/**
 * Decide whether the shared rescue chain should run at all.
 * Legacy is unconditionally enabled and carries an infinite combined cap so
 * every Math.min() call site reduces to the pre-existing per-phase caps.
 * Adaptive skips the whole chain when there is no learning-plan/references
 * need or when every in-scope week is already cited (additivity).
 */
function rescuePolicy({
  lpInScope = false,
  referencesInScope = false,
  scopeWeeks = 0,
  uncoveredWeeks = 0,
  mode = policyMode(),
  combinedWallCapMs = totalBudgetMs(),
} = {}) {
  const legacy = mode === POLICY_LEGACY;
  const hasNeed = Boolean(lpInScope && referencesInScope && scopeWeeks > 0);
  const enabled = legacy || (hasNeed && uncoveredWeeks > 0);
  return {
    mode: legacy ? POLICY_LEGACY : POLICY_ADAPTIVE,
    enabled,
    weekGapEnabled: enabled,
    relaxedEnabled: enabled,
    // Infinity in legacy keeps week-gap/relaxed byte-identical to today.
    combinedWallCapMs: legacy ? Infinity : Math.max(0, combinedWallCapMs),
  };
}

/**
 * Per-run wall clock shared by week-gap and relaxed. The cap is measured from
 * the first rescue call; in legacy it is unbounded. Remaining time is a floor
 * (never negative) so callers can compare with <= 0 and stop honestly.
 */
function createRescueBudget({ totalMs = totalBudgetMs(), now = Date.now, startedAt = null } = {}) {
  const cap = Number.isFinite(totalMs) ? Math.max(0, totalMs) : Infinity;
  const start = startedAt ?? now();
  return {
    capMs: cap,
    get elapsedMs() { return Math.max(0, now() - start); },
    get remainingMs() { return cap === Infinity ? Infinity : Math.max(0, cap - Math.max(0, now() - start)); },
    get exhausted() { return cap !== Infinity && Math.max(0, now() - start) >= cap; },
  };
}

/**
 * §138 rule 2 — never open a relaxed pass after week-gap consumed >= 80% of
 * the combined cap, or when week-gap already stopped on the combined budget.
 * Always allowed in legacy mode.
 */
function relaxedAllowed({ budget, weekGapElapsedMs = 0, weekGapStoppedReason = null, mode = policyMode() } = {}) {
  if (mode === POLICY_LEGACY) return true;
  if (weekGapStoppedReason === "total_budget_exhausted") return false;
  if (budget?.exhausted) return false;
  const cap = budget?.capMs ?? totalBudgetMs();
  if (!Number.isFinite(cap) || cap <= 0) return true;
  return (Number(weekGapElapsedMs) || 0) < RELAXED_TRIGGER_FRACTION * cap;
}

module.exports = { rescuePolicy, createRescueBudget, relaxedAllowed, policyMode, totalBudgetMs,
  DEFAULT_TOTAL_BUDGET_MS, RELAXED_TRIGGER_FRACTION, POLICY_ADAPTIVE, POLICY_LEGACY };
