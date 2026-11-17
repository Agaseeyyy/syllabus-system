// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ClarificationOptionSchema } from "@syllabus-system/shared";

/**
 * Drift guard (handoff §39): the clarification card offers exactly the two
 * actions the shared schema accepts. The frontend already consumes the shared
 * package at runtime, so `AiClarification` / `ClarificationOption` are derived
 * from it directly; this test pins the runtime values the UI can send, so a
 * future schema change cannot silently leave a button sending an option the
 * server rejects (or omit a newly added one).
 */
describe("clarification option single source of truth", () => {
  it("matches the UI answer options to the shared schema enum", () => {
    expect(ClarificationOptionSchema.options).toEqual(["exclude", "move_to_additional"]);
    // The two onAnswer calls in clarification-card.tsx; kept in lock-step here.
    const uiAnswerOptions = ["exclude", "move_to_additional"] as const;
    for (const option of uiAnswerOptions) {
      expect(ClarificationOptionSchema.safeParse(option).success).toBe(true);
    }
    expect(ClarificationOptionSchema.safeParse("include_anyway").success).toBe(false);
  });
});
