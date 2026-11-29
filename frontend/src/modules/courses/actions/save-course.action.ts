"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import {
  courseSchema,
  editCourseSchema,
  serializeCoursePayload,
} from "@/modules/courses/lib/schemas";
import { submitCourse } from "@/modules/courses/lib/submit-course";

export async function saveCourse(args: {
  mode: "create" | "edit";
  courseId?: string;
  payload: unknown;
  /** Create only: add to the catalog without a placement. Defaults to true. */
  catalogOnly?: boolean;
}) {
  // Course create/edit is Program Chair (and admin); the backend route enforces
  // the same. Instructors reach the catalog read-only.
  await requireUser([ROLES.PC]);

  const parsed = (args.mode === "edit" ? editCourseSchema : courseSchema).safeParse(
    args.payload,
  );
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
      // A new course joins the program catalog. Unless the chair asked for a
      // placement too, it stays visible as "Not placed" until one is added.
      ...(isEdit ? {} : { catalogOnly: args.catalogOnly ?? true }),
    },
    "Failed to save course",
  );
}
