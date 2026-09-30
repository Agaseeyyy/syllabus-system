import { ROLES } from "@/shared/constants/roles";

/**
 * Whether the viewer may change a placement card at all. The row, its schedule
 * fields and its co-instructors move together: a teacher who teaches a seat
 * decides where it sits.
 *
 * Mirrors mayRewritePlacement in backend/src/modules/courses/courses.service.js
 * — an instructor reaches only the rows naming them. A wrong read here only
 * mislabels the form; the server gates every write on its own copy of the rule.
 *
 * A placement the caller is adding has no stored row yet, and the server writes
 * a new row in full, so it is treated as writable.
 */
export function canWritePlacement(
  role: string | undefined,
  userId: string | undefined,
  placement?: { instructors?: { id: string }[] },
) {
  if (role !== ROLES.INSTRUCTOR || !placement) return true;
  return placement.instructors?.some((instructor) => instructor.id === userId) ?? false;
}
