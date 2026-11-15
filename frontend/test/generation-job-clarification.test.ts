// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { getSyllabusGenerationJob } from "@/modules/syllabus/actions/generate-ai-suggestion.action";
import { getSession, requireUser } from "@/shared/lib/auth/require-user";

const getSessionMock = vi.mocked(getSession);
const requireUserMock = vi.mocked(requireUser);
const rawFetch = globalThis.fetch;

vi.mock("@/shared/lib/auth/require-user", () => ({
  requireUser: vi.fn(),
  getSession: vi.fn(),
}));
vi.mock("@/shared/lib/auth-headers", () => ({ authHeaders: vi.fn().mockResolvedValue({}) }));

afterEach(() => {
  vi.clearAllMocks();
  getSessionMock.mockReset();
  requireUserMock.mockReset();
  vi.unstubAllGlobals();
  vi.stubGlobal("fetch", rawFetch);
});

it("carries failed-job clarification to the SAM caller", async () => {
  getSessionMock.mockResolvedValue({ id: "qa-instructor" } as never);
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

it("keeps polling when the auth session fetch fails transiently", async () => {
  getSessionMock.mockRejectedValue(new TypeError("fetch failed"));
  const jobFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    status: "done",
    result: { suggestion: { learning_plan: [{ topic: "Recursion" }] } },
  }), { status: 200 }));
  vi.stubGlobal("fetch", jobFetch);

  const result = await getSyllabusGenerationJob("job-survives-auth-fetch-failure");

  expect(result).toMatchObject({
    ok: true,
    status: "done",
    result: { suggestion: { learning_plan: [{ topic: "Recursion" }] } },
  });
  expect(jobFetch).toHaveBeenCalledTimes(1);
});

it("still short-circuits a cleanly unauthenticated session", async () => {
  getSessionMock.mockResolvedValue(null);
  const jobFetch = vi.fn();
  vi.stubGlobal("fetch", jobFetch);

  const result = await getSyllabusGenerationJob("job-never-polled");

  expect(result).toMatchObject({ ok: false, unauthenticated: true });
  expect(jobFetch).not.toHaveBeenCalled();
});
