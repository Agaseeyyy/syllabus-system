import type { Metadata } from "next";

import CoursesPage from "@/modules/courses/components/CoursesPage";

export const metadata: Metadata = {
  title: "Courses",
  description: "Manage your courses to create syllabi",
};

export default function InstructorCoursesPage() {
  return <CoursesPage />;
}
