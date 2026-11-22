// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/lib/auth/require-user", () => ({
  requireUser: vi.fn().mockResolvedValue({ id: "user-1", name: "Instructor" }),
}));
vi.mock("@/shared/lib/auth-headers", () => ({
  authHeaders: vi.fn().mockResolvedValue({ Authorization: "Bearer token" }),
}));

import { startSyllabusGeneration } from "@/modules/syllabus/actions/generate-ai-suggestion.action";

describe("startSyllabusGeneration — auto flag request body", () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ jobId: "job-1" }),
    } as Response);
  });

  function sentBody() {
    const init = vi.mocked(globalThis.fetch).mock.calls[0][1];
    return JSON.parse(init?.body as string) as Record<string, unknown>;
  }

  it("sends auto:true for Scope Auto", async () => {
    await startSyllabusGeneration({
      syllabusId: "syl-1", mode: "full", auto: true, currentContents: {},
    });
    expect(sentBody().auto).toBe(true);
  });

  it("sends auto:false for an explicit full rerun", async () => {
    await startSyllabusGeneration({
      syllabusId: "syl-1", mode: "full", auto: false, currentContents: {},
    });
    expect(sentBody().auto).toBe(false);
  });

  it("defaults to false when callers omit the flag", async () => {
    await startSyllabusGeneration({
      syllabusId: "syl-1", mode: "full", currentContents: {},
    });
    expect(sentBody().auto).toBe(false);
  });
});
