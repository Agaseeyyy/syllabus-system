import { revalidatePath } from "next/cache";

// A curriculum mutation reshapes every listing that renders a course's
// curriculum, across the three chair/admin trees that surface it.
export function revalidateCurricula() {
  revalidatePath("/dean-staff/courses");
  revalidatePath("/program-chair/courses");
  revalidatePath("/admin/courses");
  revalidatePath("/dean-staff/curricula");
  revalidatePath("/program-chair/curricula");
  revalidatePath("/admin/curricula");
}
