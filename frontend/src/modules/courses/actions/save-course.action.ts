"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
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
  // Course create/edit is Program Chair (and admin); the backend route enforces
  // the same. Instructors reach the catalog read-only.
  await requireUser([ROLES.PC]);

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
    {
      ...serializeCoursePayload(parsed.data),
      // A new course joins the program catalog, not the current load. It stays
      // visible as "Not placed" until a placement or SIAS mapping adds it.
      ...(isEdit ? {} : { catalogOnly: true }),
    },
    "Failed to save course",
  );
}
