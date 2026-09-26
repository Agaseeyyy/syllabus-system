import { revalidatePath, updateTag } from "next/cache";

// A curriculum mutation reshapes every listing that renders a course's
// curriculum, across the three chair/admin trees that surface it, plus the
// curriculum reads tagged "courses". Syllabus list/detail views embed course
// fields, so they bust the "syllabus" tag too.
export function revalidateCurricula() {
  updateTag("courses");
  updateTag("syllabus");
  revalidatePath("/dean-staff/courses");
  revalidatePath("/program-chair/courses");
  revalidatePath("/admin/courses");
  revalidatePath("/dean-staff/curricula");
  revalidatePath("/program-chair/curricula");
  revalidatePath("/admin/curricula");
}
