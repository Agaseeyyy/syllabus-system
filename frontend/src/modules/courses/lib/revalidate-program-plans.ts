import { revalidatePath, updateTag } from "next/cache";

// A plan mutation reshapes every listing that renders a course's
// placements, across the two chair/admin trees that surface it, plus the
// plan reads tagged "courses". Syllabus list/detail views embed course
// fields, so they bust the "syllabus" tag too.
export function revalidateProgramPlans() {
  updateTag("courses");
  updateTag("syllabus");
  revalidatePath("/program-chair/courses");
  revalidatePath("/admin/courses");
  revalidatePath("/program-chair/program-plans");
  revalidatePath("/admin/program-plans");
}
