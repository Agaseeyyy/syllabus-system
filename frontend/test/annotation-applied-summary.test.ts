import { describe, expect, it } from "vitest";

import { annotationAppliedSummary } from "@/modules/syllabus/utils/annotation-applied-summary";

describe("annotationAppliedSummary", () => {
  it("keeps the built-in-only wording and counts, zeros included", () => {
    expect(annotationAppliedSummary({ sdg: 2, gad: 0, ai: 1 })).toBe("SDG 2 · GAD 0 · AI 1");
  });

  it("counts configured dimensions in order with their labels", () => {
    const dimensions = [
      { key: "sdg", label: "SDG", color: "cyan" },
      { key: "gad", label: "GAD", color: "yellow" },
      { key: "ai", label: "AI", color: "green" },
      { key: "dei", label: "DEI", color: "magenta" },
    ];
    expect(annotationAppliedSummary({ sdg: 1, dei: 3 }, dimensions))
      .toBe("SDG 1 · GAD 0 · AI 0 · DEI 3");
  });

  it("appends an unconfigured custom count instead of dropping it", () => {
    expect(annotationAppliedSummary({ sdg: 1, gad: 2, ai: 0, digital: 5 }))
      .toBe("SDG 1 · GAD 2 · AI 0 · digital 5");
  });
});
