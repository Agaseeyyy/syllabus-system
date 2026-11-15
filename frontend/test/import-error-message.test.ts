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

import { importSyllabusAction } from "@/modules/syllabus/actions/import-syllabus.action";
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
  const BACKEND_MESSAGE = "This template is too large to map in one pass. Trim its fields or split the import.";

  it("readApiError returns the backend message body of a non-2xx response", async () => {
    const res = {
      ok: false,
      status: 502,
      statusText: "Bad Gateway",
      json: async () => ({ success: false, message: BACKEND_MESSAGE }),
    } as unknown as Response;
    await expect(readApiError(res)).resolves.toBe(BACKEND_MESSAGE);
  });

  it("importSyllabusAction surfaces the backend message on a 502 mapper refusal", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => ({ success: false, message: BACKEND_MESSAGE }),
    } as unknown as Response);

    const fd = new FormData();
    fd.append("file", docxFile());
    const result = await importSyllabusAction(fd);

    expect(result.success).toBe(false);
    expect(result.error).toBe(BACKEND_MESSAGE);
  });

  it("commitImportCourseSelectionAction surfaces the backend message on a non-2xx response", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ success: false, message: "A syllabus already exists for this course, curriculum, academic year, and semester." }),
    } as unknown as Response);

    const result = await commitImportCourseSelectionAction({
      templateId: "tpl-1",
      contents: {},
      courseId: "course-1",
      curriculumId: "curr-1",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe("A syllabus already exists for this course, curriculum, academic year, and semester.");
    }
  });
});
