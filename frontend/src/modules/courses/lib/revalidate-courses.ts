import { revalidatePath, updateTag } from "next/cache";

// A course mutation reshapes the roster view rendered in every role tree
// that surfaces courses, and the curriculum/course reads tagged "courses".
// Syllabus list/detail views embed course fields, so they bust the
// "syllabus" tag too.
export function revalidateCourses() {
  updateTag("courses");
  updateTag("syllabus");
  revalidatePath("/instructors/courses");
  revalidatePath("/dean-staff/courses");
  revalidatePath("/program-chair/courses");
  revalidatePath("/admin/courses");
}
