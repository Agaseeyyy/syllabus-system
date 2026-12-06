import type {
  GenerationPhaseTiming,
  GenerationProgress,
  GenerationTiming,
} from "@/modules/syllabus/types/ai";

export type GenerationEta =
  | { kind: "estimating"; label: "Estimating…" }
  | { kind: "finishing"; label: "Finishing…" }
  | { kind: "estimate"; label: string; minMs: number; maxMs: number };

const DEFAULT_TAIL_ALLOWANCE_MS = 8_000;
const FINISHING_THRESHOLD_MS = 5_000;
const MAX_SECTION_CONCURRENCY = 3;
// Before the first step completes there is no observed duration to average.
// Use a coarse per-step budget so the UI shows a range instead of
// "Estimating…" for the whole first step.
const INITIAL_STEP_BUDGET_MS = 15_000;
const INITIAL_ESTIMATE_LOW_FACTOR = 0.65;
const INITIAL_ESTIMATE_HIGH_FACTOR = 1.35;

function parseIsoMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function getWorkStartMs(
  timing: GenerationTiming | null | undefined,
  phases: GenerationPhaseTiming[],
): number | null {
  const planPhase = phases.find((phase) => phase.name === "plan");
  const planEndedAt = parseIsoMs(planPhase?.endedAt);
  if (planEndedAt !== null) return planEndedAt;

  const baseStart = timing?.startedAt ?? timing?.createdAt ?? null;
  if (baseStart !== null && planPhase && planPhase.ms > 0) {
    return baseStart + planPhase.ms;
  }
  return baseStart;
}

function getTailAllowanceMs(phases: GenerationPhaseTiming[]): number {
  const hasPostSectionPhase = phases.some(
    (phase) =>
      phase.name === "citations" ||
      phase.name === "review" ||
      phase.name === "assemble",
  );
  if (phases.some((phase) => phase.name === "assemble")) return 0;
  if (phases.some((phase) => phase.name === "review")) return 2_000;
  if (hasPostSectionPhase) return 4_000;
  return DEFAULT_TAIL_ALLOWANCE_MS;
}

function computeEffectiveConcurrency(
  sectionPhases: GenerationPhaseTiming[],
  workElapsedMs: number | null,
): number {
  if (sectionPhases.length <= 1) return 1;
  const totalSectionMs = sectionPhases.reduce((sum, phase) => sum + Math.max(0, phase.ms), 0);

  const starts = sectionPhases
    .map((phase) => parseIsoMs(phase.startedAt))
    .filter((value): value is number => value !== null);
  const ends = sectionPhases
    .map((phase) => parseIsoMs(phase.endedAt))
    .filter((value): value is number => value !== null);

  if (starts.length === sectionPhases.length && ends.length === sectionPhases.length) {
    const wallSpanMs = Math.max(1_000, Math.max(...ends) - Math.min(...starts));
    return Math.max(1, Math.min(MAX_SECTION_CONCURRENCY, totalSectionMs / wallSpanMs));
  }

  if (workElapsedMs !== null && workElapsedMs > 0) {
    return Math.max(1, Math.min(MAX_SECTION_CONCURRENCY, totalSectionMs / Math.max(1_000, workElapsedMs)));
  }

  return 1;
}

function roundSecondsCoarse(ms: number): number {
  const seconds = Math.max(5, Math.round(ms / 5_000) * 5);
  return seconds;
}

function formatDurationRange(lowMs: number, highMs: number): string {
  const clampedLow = Math.max(FINISHING_THRESHOLD_MS, lowMs);
  const clampedHigh = Math.max(clampedLow, highMs);

  const lowSec = roundSecondsCoarse(clampedLow);
  const highSec = roundSecondsCoarse(clampedHigh);

  if (highSec <= 90) {
    if (lowSec === highSec) return `~${lowSec}s left`;
    return `~${lowSec}–${highSec}s left`;
  }

  const lowMin = Math.max(1, Math.round(clampedLow / 60_000));
  const highMin = Math.max(lowMin, Math.round(clampedHigh / 60_000));
  if (lowMin === highMin) return `~${lowMin} min left`;
  return `~${lowMin}–${highMin} min left`;
}

/**
 * Estimates remaining syllabus generation time from backend job timing and
 * step progress. Never returns zero or negative durations.
 */
export function estimateGenerationEta({
  progress,
  timing,
  nowMs,
}: {
  progress: GenerationProgress | null | undefined;
  timing?: GenerationTiming | null;
  nowMs?: number;
}): GenerationEta {
  if (!progress || !Array.isArray(progress.steps) || progress.steps.length === 0) {
    return { kind: "estimating", label: "Estimating…" };
  }

  const totalSteps = progress.steps.length;
  const doneSet = new Set(progress.done ?? []);
  const doneCount = progress.steps.filter((step) => doneSet.has(step)).length;

  if (doneCount >= totalSteps) {
    return { kind: "finishing", label: "Finishing…" };
  }

  const phases = timing?.phases ?? [];
  const sectionPhases = phases.filter((phase) => phase.name.startsWith("section."));
  const fulfilledSections = sectionPhases.filter(
    (phase) => phase.status !== "rejected" && phase.ms > 0,
  );
  const hasFailedSection = sectionPhases.some((phase) => phase.status === "rejected");

  const referenceNow = nowMs ?? timing?.serverNow ?? Date.now();
  const workStartMs = getWorkStartMs(timing, phases);
  const workElapsedMs =
    workStartMs !== null ? Math.max(0, referenceNow - workStartMs) : null;

  // If the only completed section(s) failed and we have no fulfilled section
  // timing, avoid deriving a misleading estimate from a fast failure.
  if (sectionPhases.length > 0 && fulfilledSections.length === 0) {
    return { kind: "estimating", label: "Estimating…" };
  }

  if (doneCount === 0) {
    if (workElapsedMs === null) {
      return { kind: "estimating", label: "Estimating…" };
    }
    // Keep a small positive floor so a slow first step still reports time
    // rather than claiming the run is finishing before any step is done.
    const nominalRemainingMs = Math.max(
      INITIAL_STEP_BUDGET_MS / 2,
      totalSteps * INITIAL_STEP_BUDGET_MS - workElapsedMs,
    );
    const minMs = Math.max(
      FINISHING_THRESHOLD_MS,
      Math.round(nominalRemainingMs * INITIAL_ESTIMATE_LOW_FACTOR),
    );
    const maxMs = Math.max(
      minMs,
      Math.round(nominalRemainingMs * INITIAL_ESTIMATE_HIGH_FACTOR),
    );
    return {
      kind: "estimate",
      label: formatDurationRange(minMs, maxMs),
      minMs,
      maxMs,
    };
  }

  let effectivePerStepMs: number | null = null;
  let highUncertainty = doneCount === 1 || hasFailedSection;

  if (fulfilledSections.length > 0) {
    const durations = fulfilledSections.map((phase) => phase.ms);
    const avgSectionMs =
      durations.reduce((sum, ms) => sum + ms, 0) / durations.length;
    const concurrency = computeEffectiveConcurrency(sectionPhases, workElapsedMs);
    effectivePerStepMs = avgSectionMs / concurrency;

    if (durations.length >= 2) {
      const minDuration = Math.min(...durations);
      const maxDuration = Math.max(...durations);
      if (minDuration > 0 && maxDuration / minDuration >= 1.8) {
        highUncertainty = true;
      }
    }
  } else if (workElapsedMs !== null && workElapsedMs > 0) {
    // Chunked full generation reports progress in bursts: the first chunk can
    // finish quickly while the content-heavy chunks land near the end. A
    // wall-clock average therefore swings too much; use a coarse budget per
    // remaining step instead.
    effectivePerStepMs = INITIAL_STEP_BUDGET_MS;
  }

  if (effectivePerStepMs === null || effectivePerStepMs <= 0) {
    return { kind: "estimating", label: "Estimating…" };
  }

  const remainingSteps = totalSteps - doneCount;
  const tailMs = getTailAllowanceMs(phases);

  const estimatedRemainingWorkMs =
    fulfilledSections.length > 0 && workElapsedMs !== null
      ? totalSteps * effectivePerStepMs - workElapsedMs
      : remainingSteps * effectivePerStepMs;

  const remainingTotalMs = estimatedRemainingWorkMs + tailMs;

  if (remainingTotalMs <= FINISHING_THRESHOLD_MS) {
    return { kind: "finishing", label: "Finishing…" };
  }

  if (remainingTotalMs >= 60_000) {
    highUncertainty = true;
  }

  const minMs = highUncertainty
    ? Math.max(FINISHING_THRESHOLD_MS, Math.round(remainingTotalMs * 0.75))
    : Math.max(FINISHING_THRESHOLD_MS, Math.round(remainingTotalMs));
  const maxMs = highUncertainty
    ? Math.max(minMs, Math.round(remainingTotalMs * 1.35))
    : minMs;

  return {
    kind: "estimate",
    label: formatDurationRange(minMs, maxMs),
    minMs,
    maxMs,
  };
}
