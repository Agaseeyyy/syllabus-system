import type {
  InstructorCourse,
  ProgramOption,
} from "@/modules/courses/types";
import { API_BASE_URL } from "@/shared/config/constants";
import { headers } from "next/headers";
import { requireUser } from "@/modules/auth/data/require-user";

export async function getInstructorCourses(): Promise<{
  courses: InstructorCourse[];
  programs: ProgramOption[];
  error: string | null;
}> {
  await requireUser();
  try {
    const res = await fetch(`${API_BASE_URL}/v1/courses/instructor`, {
      headers: await headers(),
    });

    if (!res.ok) {
      throw new Error(`Failed to fetch courses: ${res.statusText}`);
    }

    const json = await res.json();
    const courses = json.courses.map(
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
    return { courses, programs: json.programs, error: null };
  } catch (err) {
    console.error(err);
    return { courses: [], programs: [], error: String(err) };
  }
}
