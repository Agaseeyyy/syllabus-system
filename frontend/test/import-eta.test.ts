import { describe, expect, it } from "vitest";
import { estimateImportEta } from "@/modules/syllabus/utils/import-eta";
import type { ImportProgress, ImportTiming } from "@/modules/syllabus/types/import";

const IMPORT_STEPS = [
  "Validating document",
  "Extracting sections and tables",
  "Checking course details",
  "Mapping content to template",
  "Synchronizing course metadata",
  "Resolving standards and SDGs",
  "Creating draft syllabus",
];

function makeProgress(overrides: Partial<ImportProgress> = {}): ImportProgress {
  return {
    steps: IMPORT_STEPS,
    done: [],
    current: IMPORT_STEPS[0],
    total: IMPORT_STEPS.length,
    ...overrides,
  };
}

function timingWith(
  serverNow: number,
  steps: ImportTiming["steps"] = [],
): ImportTiming {
  return {
    createdAt: 1_000,
    startedAt: 1_000,
    updatedAt: serverNow,
    serverNow,
    steps,
  };
}

describe("estimateImportEta", () => {
  it("returns Estimating… when no timing is available", () => {
    expect(estimateImportEta({ progress: makeProgress(), timing: null })).toEqual({
      kind: "estimating",
      label: "Estimating…",
    });
    expect(
      estimateImportEta({ progress: null, timing: undefined }),
    ).toEqual({
      kind: "estimating",
      label: "Estimating…",
    });
  });

  it("shows a coarse range while the first step is running", () => {
    const eta = estimateImportEta({
      progress: makeProgress({ current: "Validating document" }),
      timing: timingWith(2_000, [
        {
          name: "Validating document",
          startedAt: 1_000,
          endedAt: null,
          ms: 0,
        },
      ]),
    });

    expect(eta.kind).toBe("estimate");
    if (eta.kind === "estimate") {
      expect(eta.minMs).toBeGreaterThan(0);
      expect(eta.maxMs).toBeGreaterThan(eta.minMs);
      expect(eta.label).toMatch(/^~\d+(–\d+)?(s| min) left$/);
    }
  });

  it("subtracts elapsed time from the current step", () => {
    const steps: ImportTiming["steps"] = [
      { name: "Validating document", startedAt: 1_000, endedAt: 1_500, ms: 500 },
      { name: "Extracting sections and tables", startedAt: 1_500, endedAt: 3_000, ms: 1_500 },
      { name: "Checking course details", startedAt: 3_000, endedAt: 4_000, ms: 1_000 },
      { name: "Mapping content to template", startedAt: 4_000, endedAt: null, ms: 0 },
    ];
    const progress = makeProgress({
      done: IMPORT_STEPS.slice(0, 3),
      current: "Mapping content to template",
    });

    const early = estimateImportEta({
      progress,
      timing: timingWith(6_000, steps),
    });
    const later = estimateImportEta({
      progress,
      timing: timingWith(12_000, steps),
    });

    expect(early.kind).toBe("estimate");
    expect(later.kind).toBe("estimate");
    if (early.kind === "estimate" && later.kind === "estimate") {
      expect(later.minMs).toBeLessThan(early.minMs);
    }
  });

  it("returns Finishing… once every step is done", () => {
    const eta = estimateImportEta({
      progress: makeProgress({
        done: IMPORT_STEPS,
        current: null,
      }),
      timing: timingWith(18_000),
    });

    expect(eta).toEqual({ kind: "finishing", label: "Finishing…" });
  });
});
