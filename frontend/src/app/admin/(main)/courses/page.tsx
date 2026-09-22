import type { Metadata } from "next";

import AdminCoursesPage from "@/modules/courses/components/admin-courses-page";

export const metadata: Metadata = {
  title: "Courses | Admin",
  description: "Manage courses and curricula",
};

export default function AdminCoursesRoute() {
  return <AdminCoursesPage />;
}
