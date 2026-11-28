import type { Metadata } from "next";

import AdminCoursesPage, {
  type CoursesSearchParams,
} from "@/modules/courses/components/admin-courses-page";

export const metadata: Metadata = {
  title: "Courses | Admin",
  description: "Manage courses and course loads",
};

export default function AdminCoursesRoute({
  searchParams,
}: {
  searchParams: Promise<CoursesSearchParams>;
}) {
  return (
    <AdminCoursesPage
      searchParams={searchParams}
      basePath="/admin/courses"
      canManageCourses
      showRpaSync
    />
  );
}
