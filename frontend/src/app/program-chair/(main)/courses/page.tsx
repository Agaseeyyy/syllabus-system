import type { Metadata } from "next";

import AdminCoursesPage from "@/modules/courses/components/admin-courses-page";

export const metadata: Metadata = {
  title: "Courses | Program Chair",
  description: "Manage courses and curricula",
};

export default function ProgramChairCoursesPage() {
  return <AdminCoursesPage />;
}
