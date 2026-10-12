// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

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

import { updateSyllabus } from "@/modules/syllabus/actions/update-syllabus.action";

function jsonResponse(body: unknown, init?: { ok?: boolean; status?: number }) {
  return {
    ok: init?.ok ?? true,
    status: init?.status ?? 200,
    statusText: "OK",
    json: async () => body,
  } as Response;
}

describe("updateSyllabus canonical save contract", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("reads canonical contents/updatedAt/standardsRevision from the wrapped resources body", async () => {
    const canonical = { learning_plan: [{ topic: "Algorithms" }], notes: "kept" };
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({
        message: "Draft syllabus updated successfully",
        resources: {
          contents: canonical,
          updatedAt: "2026-10-11T12:00:00.000Z",
          standardsRevision: "rev-9",
        },
      }),
    );

    const result = await updateSyllabus("syl-1", { learning_plan: [] }, {
      expectedUpdatedAt: "2026-10-11T11:00:00.000Z",
      standardsRevision: "rev-8",
    });

    expect(result.ok).toBe(true);
    // The version MUST come from the server, otherwise the next save reuses a
    // stale expectedUpdatedAt and spuriously 409s.
    expect(result.updatedAt).toBe("2026-10-11T12:00:00.000Z");
    expect(result.contents).toEqual(canonical);
    expect(result.standardsRevision).toBe("rev-9");

    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(init.body as string);
    expect(body.expectedUpdatedAt).toBe("2026-10-11T11:00:00.000Z");
    expect(body.baseUpdatedAt).toBe("2026-10-11T11:00:00.000Z");
    expect(body.standardsRevision).toBe("rev-8");
  });

  it("also accepts a flat canonical body if the save response is normalized", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({
        contents: { notes: "flat" },
        updatedAt: "2026-10-11T13:00:00.000Z",
        standardsRevision: "rev-10",
      }),
    );

    const result = await updateSyllabus("syl-1", { notes: "old" });
    expect(result.ok).toBe(true);
    expect(result.updatedAt).toBe("2026-10-11T13:00:00.000Z");
    expect(result.contents).toEqual({ notes: "flat" });
  });

  it("surfaces a version conflict as isConflict so callers retain pending state", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(
        { message: "This syllabus changed while saving. Refresh the draft before saving again." },
        { ok: false, status: 409 },
      ),
    );

    const result = await updateSyllabus("syl-1", { notes: "edit" }, {
      expectedUpdatedAt: "2026-10-11T09:00:00.000Z",
    });

    expect(result.ok).toBe(false);
    expect(result.isConflict).toBe(true);
    expect(result.error).toContain("changed while saving");
    expect(result.updatedAt).toBeUndefined();
  });
});
