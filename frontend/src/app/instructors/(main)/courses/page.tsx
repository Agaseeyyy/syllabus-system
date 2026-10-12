import type { Metadata } from "next";

import AdminCoursesPage, {
  type CoursesSearchParams,
} from "@/modules/courses/components/admin-courses-page";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export const metadata: Metadata = {
  title: "Courses | Instructor",
  description: "Manage courses and curricula",
};

export default async function InstructorCoursesPage({
  searchParams,
}: {
  searchParams: Promise<CoursesSearchParams>;
}) {
  // The shared page accepts any signed-in role and the proxy fails open on a
  // cold cookie cache, so this is the only gate that keeps dean staff out here.
  await requireUser([ROLES.INSTRUCTOR]);

  return (
    <AdminCoursesPage
      searchParams={searchParams}
      basePath="/instructors/courses"
      canManageCourses={false}
      // Teachers can narrow the catalog to the courses they hold, but they open
      // on the whole repository like every other role.
      showMineFilter
    />
  );
}
