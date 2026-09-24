import { revalidatePath } from "next/cache";

// A course mutation reshapes the roster view rendered in every role tree
// that surfaces courses.
export function revalidateCourses() {
  revalidatePath("/instructors/courses");
  revalidatePath("/dean-staff/courses");
  revalidatePath("/program-chair/courses");
  revalidatePath("/admin/courses");
}
