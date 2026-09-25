import { revalidatePath, updateTag } from "next/cache";

// A course mutation reshapes the roster view rendered in every role tree
// that surfaces courses, and the curriculum/course reads tagged "courses".
export function revalidateCourses() {
  updateTag("courses");
  revalidatePath("/instructors/courses");
  revalidatePath("/dean-staff/courses");
  revalidatePath("/program-chair/courses");
  revalidatePath("/admin/courses");
}
