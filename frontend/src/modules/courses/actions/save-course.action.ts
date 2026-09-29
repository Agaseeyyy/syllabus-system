"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import {
  courseSchema,
  serializeCoursePayload,
} from "@/modules/courses/lib/schemas";
import { submitCourse } from "@/modules/courses/lib/submit-course";

export async function saveCourse(args: {
  mode: "create" | "edit";
  courseId?: string;
  payload: unknown;
}) {
  await requireUser();

  const parsed = courseSchema.safeParse(args.payload);
  if (!parsed.success) {
    return {
      success: false,
      errors: parsed.error.issues
        .map((issue) => issue.message)
        .join("; "),
    };
  }

  const isEdit = args.mode === "edit" && !!args.courseId;
  return submitCourse(
    args.mode === "edit" ? "PATCH" : "POST",
    isEdit ? `/v1/courses/${args.courseId}` : "/v1/courses",
    serializeCoursePayload(parsed.data),
    "Failed to save course",
  );
}
