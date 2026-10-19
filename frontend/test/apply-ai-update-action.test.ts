// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";
import { applyAiUpdateProposal } from "@/modules/syllabus/actions/apply-ai-update.action";

vi.mock("@/shared/lib/auth/require-user", () => ({
  requireUser: vi.fn().mockResolvedValue({ id: "user-1", name: "Instructor" }),
}));

vi.mock("@/shared/lib/auth-headers", () => ({
  authHeaders: vi.fn().mockResolvedValue({ Authorization: "Bearer token" }),
}));

vi.mock("next/cache", () => ({
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

describe("applyAiUpdateProposal action", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("sends POST to /v1/syllabus/:id/ai-updates/:proposalId/apply with groupIds only", async () => {
    let capturedUrl = "";
    let capturedMethod = "";
    let capturedBody = "";

    globalThis.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      capturedMethod = init?.method ?? "";
      capturedBody = (init?.body as string) ?? "";
      return {
        ok: true,
        status: 200,
        json: async () => ({
          syllabusId: "syl-1",
          updatedAt: "2026-10-11T12:00:00Z",
          standardsRevision: "rev-1",
          contents: { learning_plan: [{ topic: "Algorithms" }] },
          diffSummary: { addedRows: 3 },
          receipt: {
            proposalId: "prop-1",
            appliedGroupIds: ["grp-1"],
            appliedAt: "2026-10-11T12:00:00Z",
            appliedBy: "user-1",
          },
        }),
      } as Response;
    });

    const result = await applyAiUpdateProposal({
      syllabusId: "syl-1",
      proposalId: "prop-1",
      groupIds: ["grp-1"],
    });

    expect(capturedUrl).toContain("/v1/syllabus/syl-1/ai-updates/prop-1/apply");
    expect(capturedMethod).toBe("POST");
    expect(JSON.parse(capturedBody)).toEqual({ groupIds: ["grp-1"] });
    // Verify NO browser replacement contents sent
    expect(JSON.parse(capturedBody).contents).toBeUndefined();

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.syllabusId).toBe("syl-1");
      expect(result.updatedAt).toBe("2026-10-11T12:00:00Z");
      expect(result.contents).toEqual({ learning_plan: [{ topic: "Algorithms" }] });
      expect(result.receipt?.appliedGroupIds).toEqual(["grp-1"]);
    }
  });

  it("sends rejected group IDs without sending replacement contents", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true,
      json: async () => ({ syllabusId: "syl-1", updatedAt: "2026-10-11T12:00:00Z", contents: {} }),
    } as Response);
    await applyAiUpdateProposal({ syllabusId: "syl-1", proposalId: "prop-1", groupIds: ["accepted"], rejectedGroupIds: ["rejected"] });
    const body = JSON.parse(vi.mocked(globalThis.fetch).mock.calls[0][1]?.body as string);
    expect(body).toEqual({ groupIds: ["accepted"], rejectedGroupIds: ["rejected"] });
    expect(body.contents).toBeUndefined();
  });

  it("handles 409 conflict and returns isConflict: true", async () => {
    globalThis.fetch = vi.fn().mockImplementation(async () => {
      return {
        ok: false,
        status: 409,
        json: async () => ({ message: "Target section modified since proposal generation." }),
        text: async () => "Conflict",
      } as Response;
    });

    const result = await applyAiUpdateProposal({
      syllabusId: "syl-1",
      proposalId: "prop-1",
      groupIds: ["grp-1"],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.isConflict).toBe(true);
      expect(result.error).toContain("Target section modified");
    }
  });

  it("handles 423 locked and returns isLocked: true", async () => {
    globalThis.fetch = vi.fn().mockImplementation(async () => {
      return {
        ok: false,
        status: 423,
        json: async () => ({ message: "Section is locked by another instructor." }),
        text: async () => "Locked",
      } as Response;
    });

    const result = await applyAiUpdateProposal({
      syllabusId: "syl-1",
      proposalId: "prop-1",
      groupIds: ["grp-1"],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.isLocked).toBe(true);
      expect(result.error).toContain("locked");
    }
  });
});
