// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ClarificationOptionSchema } from "@syllabus-system/shared";

/**
 * Drift guard (handoff §39, §49): the clarification card offers exactly the
 * options the shared schema accepts. The frontend already consumes the shared
 * package at runtime, so `AiClarification` / `ClarificationOption` are derived
 * from it directly; this test pins the runtime values the UI can send, so a
 * future schema change cannot silently leave a button sending an option the
 * server rejects (or omit a newly added one). `include_anyway` is the §49
 * instructor override for evidence-refused selections.
 */
describe("clarification option single source of truth", () => {
  it("matches the UI answer options to the shared schema enum", () => {
    expect(ClarificationOptionSchema.options).toEqual([
      "exclude",
      "move_to_additional",
      "include_anyway",
    ]);
    // The three onAnswer calls in clarification-card.tsx; kept in lock-step here.
    const uiAnswerOptions = ["exclude", "move_to_additional", "include_anyway"] as const;
    for (const option of uiAnswerOptions) {
      expect(ClarificationOptionSchema.safeParse(option).success).toBe(true);
    }
    // Unknown values are still rejected by the single source of truth.
    expect(ClarificationOptionSchema.safeParse("bypass_everything").success).toBe(false);
    expect(ClarificationOptionSchema.safeParse("").success).toBe(false);
  });
});
