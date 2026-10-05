import type { AdminCourse } from "../types/curriculum";

export const placeholderCourses: AdminCourse[] = Array.from({ length: 6 }, (_, i) => ({
  id: `loading-${i}`,
  courseCode: "IT 101",
  title: "Introduction to Computing",
  units: 3,
  status: "APPROVED",
  createdById: null,
  classes: [{ type: "Lecture", hours: 3 }],
  curriculum: [],
}));
