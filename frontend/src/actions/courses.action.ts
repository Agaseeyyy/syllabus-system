"use server";

import {
  classesFromInstructorCourseForm,
  InstructorCourseFormSchema,
} from "@syllabus-system/shared";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import type {
  InstructorCourse,
  ProgramOption,
} from "../app/instructors/(main)/courses/types";

export type DeleteCourseState =
  | undefined
  | { success: true }
  | { success: false; errors: string };

function hourFromFormEntry(v: FormDataEntryValue | null): number {
  const s = String(v ?? "").trim();
  if (s === "") return 0;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

export async function getInstructorCourses(): Promise<{
  courses: InstructorCourse[];
  error: string | null;
}> {
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/courses/instructor`,
      {
        cache: "no-store",
        headers: await headers(),
      },
    );
    if (!res.ok) {
      return {
        courses: [],
        error: `Could not load courses (${res.status})`,
      };
    }
    const json = await res.json();
    const courses = json.map(
      (c: {
        id: string;
        courseCode: string;
        title: string;
        units: number;
        prerequisites?: string | null;
        courseDescription?: string | null;
        classes?: { type: string; hours: number }[];
        programs?: { id: string; name: string }[];
      }) => ({
        id: c.id,
        courseCode: c.courseCode,
        title: c.title,
        units: c.units,
        prerequisites: c.prerequisites ?? null,
        courseDescription: c.courseDescription ?? null,
        classes: c.classes ?? [],
        programs: c.programs ?? [],
      }),
    );
    return { courses, error: null };
  } catch (e) {
    console.error(e);
    return { courses: [], error: String(e) };
  }
}

export async function fetchProgramsForCourses(): Promise<ProgramOption[]> {
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/courses`,
      {
        cache: "no-store",
        headers: await headers(),
      },
    );
    if (!res.ok) return [];
    const courses = await res.json();
    const map = new Map<string, string>();
    for (const course of courses) {
      for (const program of course.programs ?? []) {
        map.set(program.id, program.name);
      }
    }
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  } catch {
    return [];
  }
}

export async function submitCourseForm(prevState: unknown, formData: FormData) {
  const raw = {
    courseCode: String(formData.get("courseCode") ?? "").trim(),
    title: String(formData.get("title") ?? "").trim(),
    units: String(formData.get("units") ?? "").trim(),
    prerequisites: String(formData.get("prerequisites") ?? "").trim(),
    courseDescription: String(formData.get("courseDescription") ?? ""),
    programId: String(formData.get("programId") ?? "").trim(),
    lectureHours: String(formData.get("lectureHours") ?? "").trim(),
    labHours: String(formData.get("labHours") ?? "").trim(),
    onlineHours: String(formData.get("onlineHours") ?? "").trim(),
    courseId: String(formData.get("courseId") ?? "").trim(),
  };

  const candidate = {
    courseCode: raw.courseCode,
    title: raw.title,
    units: raw.units,
    programId: raw.programId,
    prerequisites: raw.prerequisites,
    courseDescription: raw.courseDescription,
    lectureHours: hourFromFormEntry(raw.lectureHours),
    labHours: hourFromFormEntry(raw.labHours),
    onlineHours: hourFromFormEntry(raw.onlineHours),
  };

  const validated = InstructorCourseFormSchema.safeParse(candidate);

  if (!validated.success) {
    return {
      errors: validated.error.flatten().fieldErrors,
      formData: raw,
    };
  }

  const body = validated.data;
  const classes = classesFromInstructorCourseForm(body);

  const isEditing = !!raw?.courseId;
  if (isEditing) {
    const courseId = raw.courseId.trim();
    if (!courseId) {
      return {
        errors: { courseId: ["Missing course"] },
        formData: raw,
      };
    }

    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/api/v1/courses/${courseId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Cookie: (await headers()).get("cookie") ?? "",
          },
          body: JSON.stringify({
            courseCode: body.courseCode,
            title: body.title,
            units: body.units,
            prerequisites: body.prerequisites ?? null,
            courseDescription: body.courseDescription ?? null,
            programIds: [body.programId],
            classes,
          }),
        },
      );

      if (!res.ok) {
        const errorData = await res.json();
        console.error("API error:", errorData);
        return {
          success: false,
          errors: errorData.errors ||
            errorData.message || { api: ["Failed to update locked fields"] },
          formData: raw,
        };
      }

      revalidatePath("/instructors/courses");
      return { success: true };
    } catch (e) {
      return {
        success: false,
        errors: { network: ["Network error occurred"] },
        formData: raw,
      };
    }
  }

  // Add
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/courses`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: (await headers()).get("cookie") ?? "",
        },
        body: JSON.stringify({
          courseCode: body.courseCode,
          title: body.title,
          units: body.units,
          prerequisites: body.prerequisites ?? null,
          courseDescription: body.courseDescription ?? null,
          programId: body.programId,
          classes,
        }),
      },
    );

    if (!res.ok) {
      const errorData = await res.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to update locked fields"] },
        formData: raw,
      };
    }

    revalidatePath("/instructors/courses");
    return { success: true };
  } catch (e) {
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
      formData: raw,
    };
  }
}

export async function deleteCourseByIdAction(
  courseId: string,
  _prev: DeleteCourseState,
  _formData: FormData,
): Promise<DeleteCourseState> {
  if (!courseId) {
    return { success: false, errors: "Missing course id" };
  }

  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/courses/${courseId}`,
      {
        method: "DELETE",
        headers: await headers(),
      },
    );

    if (!res.ok) {
      const errorData = await res.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to delete course"] },
      };
    }

    revalidatePath("/instructors/courses");
    return { success: true };
  } catch (e) {
    return { success: false, errors: String(e) };
  }
}
