// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { getSyllabusGenerationJob } from "@/modules/syllabus/actions/generate-ai-suggestion.action";

vi.mock("@/shared/lib/auth/require-user", () => ({ requireUser: vi.fn().mockResolvedValue({ id: "qa-instructor" }) }));
vi.mock("@/shared/lib/auth-headers", () => ({ authHeaders: vi.fn().mockResolvedValue({}) }));
afterEach(() => vi.unstubAllGlobals());

it("carries failed-job clarification to the SAM caller", async () => {
  const prompt = "Select Course Outcomes or Learning Plan before generating.";
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
    status: "failed", error: prompt, requiresClarification: true, clarificationPrompt: prompt,
    events: [{ at: "2026-10-11T00:00:00Z", type: "clarification", message: prompt }],
  }), { status: 200 })));
  const result = await getSyllabusGenerationJob("synthetic-job");
  expect(result.ok).toBe(false);
  expect(result.requiresClarification).toBe(true);
  expect(result.clarificationPrompt).toBe(prompt);
});
