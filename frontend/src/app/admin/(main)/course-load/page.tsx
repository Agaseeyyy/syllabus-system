import type { Metadata } from "next";

import AdminProgramPlansPage, {
  type ProgramPlansSearchParams,
} from "@/modules/courses/components/admin-program-plans-page";

export const metadata: Metadata = {
  title: "Courses Load | Admin",
  description: "Manage the courses loaded into each program",
};

export default function AdminCourseLoadRoute({
  searchParams,
}: {
  searchParams: Promise<ProgramPlansSearchParams>;
}) {
  return (
    <AdminProgramPlansPage
      searchParams={searchParams}
      basePath="/admin/course-load"
    />
  );
}
