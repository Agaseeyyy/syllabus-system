import type { Metadata } from "next";

import AdminCoursesPage, {
  type CoursesSearchParams,
} from "@/modules/courses/components/admin-courses-page";

export const metadata: Metadata = {
  title: "Courses | Program Chair",
  description: "Manage courses and programPlans",
};

export default function ProgramChairCoursesPage({
  searchParams,
}: {
  searchParams: Promise<CoursesSearchParams>;
}) {
  return (
    <AdminCoursesPage
      searchParams={searchParams}
      basePath="/program-chair/courses"
      canManageCourses
      showRpaSync
    />
  );
}
