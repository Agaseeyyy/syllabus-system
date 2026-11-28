/** Matches the planner and backend mapping key: case and punctuation agnostic. */
export function normalizeElectiveCode(value: string | null | undefined) {
  return String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** SIAS sends "Elective 1" for a slot; a real course has its own title. */
export function isGenericElectiveCourse(course: { title: string }) {
  return /^(is\s+)?elective\b/i.test(course.title.trim());
}
