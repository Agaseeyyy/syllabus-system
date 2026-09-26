"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";

// Server-side twin of the old client POST in import-course-setup-form: creates
// the course and commits the staged syllabus import against it in one backend
// call. `contents` is the staged upload payload, plain serializable JSON.
export async function commitImportCourseSetupAction(input: {
  templateId: string;
  contents: Record<string, unknown>;
  newCourse: {
    courseCode: string;
    title: string;
    units: number;
    curriculumId: string;
    yearLevel: [number];
    semester: string;
  };
}): Promise<{ success: true; data: { id: string } } | { success: false; error: string }> {
  // Redirects when the caller is signed out or lacks a role the backend gate
  // (INSTRUCTOR, PC, STAFF) allows; ADMIN passes via requireUser's bypass.
  await requireUser([ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF]);

  // Untrusted POST boundary: mirror the client-side guard so whitespace-only
  // or missing required fields never reach the backend.
  const courseCode = input.newCourse?.courseCode?.trim() ?? "";
  const title = input.newCourse?.title?.trim() ?? "";
  const curriculumId = input.newCourse?.curriculumId?.trim() ?? "";
  const templateId = input.templateId?.trim() ?? "";
  if (!courseCode || !title || !curriculumId || !templateId) {
    return {
      success: false,
      error: "Enter the course code and title, and select a curriculum.",
    };
  }

  const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

  try {
    const cookieHeader = (await headers()).get("cookie") ?? "";
    const response = await fetch(`${backendUrl}/api/v1/syllabus/import/commit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader,
      },
      body: JSON.stringify({
        templateId,
        contents: input.contents,
        newCourse: { ...input.newCourse, courseCode, title, curriculumId },
      }),
    });

    if (!response.ok) {
      const txt = await response.text().catch(() => response.statusText);
      let msg = txt;
      try {
        const json = JSON.parse(txt);
        msg = json.error || json.message || txt;
      } catch {}
      return {
        success: false,
        error: msg || "Could not create course and import syllabus. Try again.",
      };
    }

    const data = await response.json().catch(() => ({}));
    const row = (data?.resources ?? data) as Record<string, unknown>;
    const id = (row?.id as string) || "";
    updateTag("syllabus");
    updateTag("courses");
    return {
      success: true,
      data: { id },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      error: message || "Network error during import. Check your connection and try again.",
    };
  }
}
