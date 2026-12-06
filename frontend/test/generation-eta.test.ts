import { describe, expect, it } from "vitest";
import { estimateGenerationEta } from "@/modules/syllabus/utils/generation-eta";
import type { GenerationProgress, GenerationTiming } from "@/modules/syllabus/types/ai";

function makeProgress(overrides: Partial<GenerationProgress> = {}): GenerationProgress {
  return {
    steps: ["outcomes", "learning_plan", "course_outline", "assessment"],
    done: [],
    current: "outcomes",
    total: 4,
    ...overrides,
  };
}

describe("estimateGenerationEta", () => {
  it("returns Estimating… when there is no progress yet", () => {
    expect(estimateGenerationEta({ progress: null, timing: null })).toEqual({
      kind: "estimating",
      label: "Estimating…",
    });

    expect(
      estimateGenerationEta({
        progress: makeProgress({ steps: [], done: [], current: null, total: 0 }),
        timing: { startedAt: 1000, serverNow: 3000 },
      }),
    ).toEqual({
      kind: "estimating",
      label: "Estimating…",
    });

  });

  it("shows a coarse range before the first step completes", () => {
    const eta = estimateGenerationEta({
      progress: makeProgress({ done: [], current: "outcomes" }),
      timing: { startedAt: 1000, serverNow: 8000 },
    });

    expect(eta.kind).toBe("estimate");
    if (eta.kind === "estimate") {
      expect(eta.minMs).toBeGreaterThan(0);
      expect(eta.maxMs).toBeGreaterThan(eta.minMs);
      expect(eta.label).toMatch(/^~\d+(–\d+)?(s| min) left$/);
    }
  });

  it("shows a coarse range for a single-step run before it finishes", () => {
    const eta = estimateGenerationEta({
      progress: makeProgress({ steps: ["section"], done: [], current: "section", total: 1 }),
      timing: { startedAt: 1000, serverNow: 11_000 },
    });

    expect(eta.kind).toBe("estimate");
    if (eta.kind === "estimate") {
      expect(eta.label).toMatch(/^~\d+(–\d+)?s left$/);
      expect(eta.maxMs).toBeGreaterThan(eta.minMs);
    }
  });

  it("does not extrapolate from a fast first chunk", () => {
    const eta = estimateGenerationEta({
      progress: makeProgress({
        steps: ["metadata", "outcomes", "learning_plan", "assessment"],
        done: ["metadata"],
        current: "outcomes",
        total: 4,
      }),
      // The first chunk finished in 15s; the remaining content-heavy chunks
      // need materially more than that.
      timing: { startedAt: 1000, serverNow: 16_000 },
    });

    expect(eta.kind).toBe("estimate");
    if (eta.kind === "estimate") {
      expect(eta.minMs).toBeGreaterThan(30_000);
      expect(eta.maxMs).toBeGreaterThan(eta.minMs);
    }
  });

  it("uses a range with tail allowance after one completed section", () => {
    const startMs = 1_700_000_000_000;
    const timing: GenerationTiming = {
      startedAt: startMs,
      serverNow: startMs + 16_000,
      phases: [
        {
          name: "section.outcomes",
          startedAt: new Date(startMs + 1_000).toISOString(),
          endedAt: new Date(startMs + 16_000).toISOString(),
          ms: 15_000,
          status: "fulfilled",
        },
      ],
    };

    const eta = estimateGenerationEta({
      progress: makeProgress({ done: ["outcomes"], current: "learning_plan" }),
      timing,
    });

    expect(eta.kind).toBe("estimate");
    if (eta.kind === "estimate") {
      expect(eta.minMs).toBeGreaterThan(0);
      expect(eta.maxMs).toBeGreaterThan(eta.minMs);
      expect(eta.label).toMatch(/^~\d+(–\d+)?(s| min) left$/);
    }
  });

  it("returns Finishing… when all sections are done", () => {
    const eta = estimateGenerationEta({
      progress: makeProgress({
        done: ["outcomes", "learning_plan", "course_outline", "assessment"],
        current: null,
      }),
      timing: { startedAt: 1000, serverNow: 45_000 },
    });

    expect(eta).toEqual({ kind: "finishing", label: "Finishing…" });
  });

  it("returns Finishing… on stale or overrun estimates without showing zero or negative time", () => {
    const startMs = 1_700_000_000_000;
    const timing: GenerationTiming = {
      startedAt: startMs,
      serverNow: startMs + 95_000,
      phases: [
        {
          name: "section.outcomes",
          startedAt: new Date(startMs).toISOString(),
          endedAt: new Date(startMs + 15_000).toISOString(),
          ms: 15_000,
          status: "fulfilled",
        },
        {
          name: "section.learning_plan",
          startedAt: new Date(startMs + 15_000).toISOString(),
          endedAt: new Date(startMs + 30_000).toISOString(),
          ms: 15_000,
          status: "fulfilled",
        },
      ],
    };

    const eta = estimateGenerationEta({
      progress: makeProgress({
        done: ["outcomes", "learning_plan"],
        current: "course_outline",
      }),
      timing,
    });

    expect(eta).toEqual({ kind: "finishing", label: "Finishing…" });
  });

  it("accounts for concurrent sections so parallel throughput is not overestimated", () => {
    const startMs = 1_700_000_000_000;
    const timing: GenerationTiming = {
      startedAt: startMs,
      serverNow: startMs + 21_000,
      phases: [
        {
          name: "section.outcomes",
          startedAt: new Date(startMs).toISOString(),
          endedAt: new Date(startMs + 20_000).toISOString(),
          ms: 20_000,
          status: "fulfilled",
        },
        {
          name: "section.learning_plan",
          startedAt: new Date(startMs + 1_000).toISOString(),
          endedAt: new Date(startMs + 21_000).toISOString(),
          ms: 20_000,
          status: "fulfilled",
        },
      ],
    };

    const eta = estimateGenerationEta({
      progress: makeProgress({
        done: ["outcomes", "learning_plan"],
        current: "course_outline",
      }),
      timing,
    });

    expect(eta.kind).toBe("estimate");
    if (eta.kind === "estimate") {
      // 2 remaining sections at ~10.5s wall time each (~21s) + 8s tail = ~29s,
      // not 48s as naive sequential summation would produce.
      expect(eta.maxMs).toBeLessThan(35_000);
      expect(eta.minMs).toBeGreaterThan(20_000);
    }
  });

  it("ignores fast-failed section durations and widens uncertainty when a section fails", () => {
    const startMs = 1_700_000_000_000;
    const timingWithOneFulfilledAndOneFailed: GenerationTiming = {
      startedAt: startMs,
      serverNow: startMs + 16_000,
      phases: [
        {
          name: "section.outcomes",
          startedAt: new Date(startMs).toISOString(),
          endedAt: new Date(startMs + 15_000).toISOString(),
          ms: 15_000,
          status: "fulfilled",
        },
        {
          name: "section.learning_plan",
          startedAt: new Date(startMs + 15_000).toISOString(),
          endedAt: new Date(startMs + 15_300).toISOString(),
          ms: 300,
          status: "rejected",
        },
      ],
    };

    const eta = estimateGenerationEta({
      progress: makeProgress({
        done: ["outcomes", "learning_plan"],
        current: "course_outline",
      }),
      timing: timingWithOneFulfilledAndOneFailed,
    });

    expect(eta.kind).toBe("estimate");
    if (eta.kind === "estimate") {
      // Should use the 15s fulfilled section rather than dragging down with 300ms failure.
      expect(eta.minMs).toBeGreaterThan(25_000);
      expect(eta.maxMs).toBeGreaterThan(eta.minMs);
    }

    // When only a failed section has completed, return Estimating…
    const onlyFailed = estimateGenerationEta({
      progress: makeProgress({ done: ["outcomes"], current: "learning_plan" }),
      timing: {
        startedAt: startMs,
        serverNow: startMs + 500,
        phases: [
          {
            name: "section.outcomes",
            startedAt: new Date(startMs).toISOString(),
            endedAt: new Date(startMs + 300).toISOString(),
            ms: 300,
            status: "rejected",
          },
        ],
      },
    });
    expect(onlyFailed).toEqual({ kind: "estimating", label: "Estimating…" });
  });
});
