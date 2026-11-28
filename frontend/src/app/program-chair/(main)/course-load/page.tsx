import type { Metadata } from "next";

import AdminProgramPlansPage, {
  type ProgramPlansSearchParams,
} from "@/modules/courses/components/admin-program-plans-page";

export const metadata: Metadata = {
  title: "Courses Load | Program Chair",
  description: "Manage the courses loaded into each program",
};

export default function ProgramChairCourseLoadPage({
  searchParams,
}: {
  searchParams: Promise<ProgramPlansSearchParams>;
}) {
  return (
    <AdminProgramPlansPage
      searchParams={searchParams}
      basePath="/program-chair/course-load"
    />
  );
}
