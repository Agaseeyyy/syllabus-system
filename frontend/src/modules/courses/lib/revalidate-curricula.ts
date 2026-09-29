import { revalidatePath, updateTag } from "next/cache";

// A curriculum mutation reshapes every listing that renders a course's
// curriculum, across the two chair/admin trees that surface it, plus the
// curriculum reads tagged "courses". Syllabus list/detail views embed course
// fields, so they bust the "syllabus" tag too.
export function revalidateCurricula() {
  updateTag("courses");
  updateTag("syllabus");
  revalidatePath("/program-chair/courses");
  revalidatePath("/admin/courses");
  revalidatePath("/program-chair/curricula");
  revalidatePath("/admin/curricula");
}
