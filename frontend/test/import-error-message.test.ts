// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn().mockResolvedValue({ id: "user-1", role: "INSTRUCTOR" }),
}));

vi.mock("@/shared/lib/auth/require-user", () => ({
  requireUser: mocks.requireUser,
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue({ get: () => "" }),
}));
vi.mock("@/shared/lib/auth-headers", () => ({
  authHeaders: vi.fn().mockResolvedValue({ Authorization: "Bearer token" }),
}));

import {
  getImportSyllabusJobAction,
  startImportSyllabusAction,
} from "@/modules/syllabus/actions/import-syllabus.action";
import { commitImportCourseSelectionAction } from "@/modules/syllabus/actions/commit-import.action";
import { readApiError } from "@/modules/syllabus/utils/api-error";

function docxFile(): File {
  return new File(["docx-bytes"], "IT-316.docx", {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("import error message fidelity", () => {
  // The live IT-316 case: the backend mapper refused with a precise,
  // user-actionable 502, but the dialog showed a generic fallback.
  const BACKEND_MESSAGE =
    "This template is too large to map in one pass. Trim its fields or split the import.";

  it("readApiError returns the backend message body of a non-2xx response", async () => {
    const res = {
      ok: false,
      status: 502,
      statusText: "Bad Gateway",
      json: async () => ({ success: false, message: BACKEND_MESSAGE }),
    } as unknown as Response;
    await expect(readApiError(res)).resolves.toBe(BACKEND_MESSAGE);
  });

  it("startImportSyllabusAction surfaces the backend message on a 502 refusal", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => ({ success: false, message: BACKEND_MESSAGE }),
    } as unknown as Response);

    const fd = new FormData();
    fd.append("file", docxFile());
    const result = await startImportSyllabusAction(fd);

    expect(result).toEqual({ success: false, error: BACKEND_MESSAGE });
  });

  it("startImportSyllabusAction returns the backend job id and initial progress", async () => {
    const progress = {
      steps: ["Validating document", "Extracting sections and tables"],
      done: [],
      current: "Validating document",
      total: 2,
    };
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ jobId: "job-1", status: "pending", progress }),
    } as unknown as Response);

    const fd = new FormData();
    fd.append("file", docxFile());
    await expect(startImportSyllabusAction(fd)).resolves.toEqual({
      success: true,
      jobId: "job-1",
      progress,
    });
  });

  it("getImportSyllabusJobAction maps a done job to its result", async () => {
    const result = { ok: true, resources: { id: "syllabus-1" } };
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ jobId: "job-1", status: "done", result }),
    } as unknown as Response);

    await expect(getImportSyllabusJobAction("job-1")).resolves.toEqual({
      success: true,
      status: "done",
      progress: null,
      result,
    });
  });

  it("commitImportCourseSelectionAction surfaces the backend message on a non-2xx response", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({
        success: false,
        message:
          "A syllabus already exists for this course, programPlan, academic year, and semester.",
      }),
    } as unknown as Response);

    const result = await commitImportCourseSelectionAction({
      templateId: "tpl-1",
      contents: {},
      courseId: "course-1",
      programId: "curr-1",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe(
        "A syllabus already exists for this course, programPlan, academic year, and semester.",
      );
    }
  });
});
