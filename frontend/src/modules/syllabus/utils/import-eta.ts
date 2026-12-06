import type {
  ImportProgress,
  ImportStepTiming,
  ImportTiming,
} from "@/modules/syllabus/types/import";

export type ImportEta =
  | { kind: "estimating"; label: "Estimating…" }
  | { kind: "finishing"; label: "Finishing…" }
  | { kind: "estimate"; label: string; minMs: number; maxMs: number };

const FINISHING_THRESHOLD_MS = 5_000;
const TAIL_ALLOWANCE_MS = 2_000;
const DEFAULT_STEP_BUDGET_MS = 2_000;
const EXTRACTION_STEP_BUDGET_MS = 10_000;
const MAPPING_STEP_BUDGET_MS = 30_000;
const ESTIMATE_LOW_FACTOR = 0.65;
const ESTIMATE_HIGH_FACTOR = 1.4;

function stepBudgetMs(name: string): number {
  if (name === "Extracting sections and tables") return EXTRACTION_STEP_BUDGET_MS;
  if (name === "Mapping content to template") return MAPPING_STEP_BUDGET_MS;
  return DEFAULT_STEP_BUDGET_MS;
}

function parseStepTimings(timing: ImportTiming | null | undefined): ImportStepTiming[] {
  return Array.isArray(timing?.steps) ? timing.steps : [];
}

function roundSecondsCoarse(ms: number): number {
  return Math.max(5, Math.round(ms / 5_000) * 5);
}

function formatDurationRange(lowMs: number, highMs: number): string {
  const clampedLow = Math.max(FINISHING_THRESHOLD_MS, lowMs);
  const clampedHigh = Math.max(clampedLow, highMs);
  const lowSec = roundSecondsCoarse(clampedLow);
  const highSec = roundSecondsCoarse(clampedHigh);

  if (highSec <= 90) {
    return lowSec === highSec ? `~${lowSec}s left` : `~${lowSec}–${highSec}s left`;
  }

  const lowMin = Math.max(1, Math.round(clampedLow / 60_000));
  const highMin = Math.max(lowMin, Math.round(clampedHigh / 60_000));
  return lowMin === highMin ? `~${lowMin} min left` : `~${lowMin}–${highMin} min left`;
}

/**
 * Estimates remaining DOCX import time from the backend's entered-step
 * timings. The step budgets are coarse because extraction and LLM mapping
 * vary with the document; they only fill steps that have not completed yet.
 */
export function estimateImportEta({
  progress,
  timing,
  nowMs,
}: {
  progress: ImportProgress | null | undefined;
  timing?: ImportTiming | null;
  nowMs?: number;
}): ImportEta {
  if (!progress || !Array.isArray(progress.steps) || progress.steps.length === 0) {
    return { kind: "estimating", label: "Estimating…" };
  }

  const totalSteps = progress.steps.length;
  const doneSet = new Set(progress.done ?? []);
  const doneCount = progress.steps.filter((step) => doneSet.has(step)).length;

  if (doneCount >= totalSteps) {
    return { kind: "finishing", label: "Finishing…" };
  }

  const stepTimings = parseStepTimings(timing);
  const startedAt = timing?.startedAt ?? timing?.createdAt ?? null;
  if (startedAt === null) {
    return { kind: "estimating", label: "Estimating…" };
  }

  const referenceNow = nowMs ?? timing?.serverNow ?? Date.now();
  const byName = new Map(stepTimings.map((step) => [step.name, step]));
  const remainingSteps = progress.steps.filter((step) => !doneSet.has(step));

  let remainingWorkMs = 0;
  for (const step of remainingSteps) {
    const stepTiming = byName.get(step);
    let budget = stepBudgetMs(step);
    if (stepTiming && stepTiming.endedAt === null) {
      const elapsedInStep = Math.max(0, referenceNow - stepTiming.startedAt);
      budget = Math.max(1_000, budget - elapsedInStep);
    }
    remainingWorkMs += budget;
  }

  const remainingTotalMs = remainingWorkMs + TAIL_ALLOWANCE_MS;
  if (remainingTotalMs <= FINISHING_THRESHOLD_MS) {
    return { kind: "finishing", label: "Finishing…" };
  }

  const highUncertainty = doneCount < 2 || remainingTotalMs >= 60_000;
  const minMs = highUncertainty
    ? Math.max(FINISHING_THRESHOLD_MS, Math.round(remainingTotalMs * ESTIMATE_LOW_FACTOR))
    : Math.max(FINISHING_THRESHOLD_MS, Math.round(remainingTotalMs));
  const maxMs = highUncertainty
    ? Math.max(minMs, Math.round(remainingTotalMs * ESTIMATE_HIGH_FACTOR))
    : minMs;

  return {
    kind: "estimate",
    label: formatDurationRange(minMs, maxMs),
    minMs,
    maxMs,
  };
}
