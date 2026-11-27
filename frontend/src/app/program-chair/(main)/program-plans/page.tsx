import type { Metadata } from "next";

import AdminProgramPlansPage, {
  type ProgramPlansSearchParams,
} from "@/modules/courses/components/admin-program-plans-page";

export const metadata: Metadata = {
  title: "ProgramPlans | Program Chair",
  description: "Manage programPlans",
};

export default function ProgramChairProgramPlansPage({
  searchParams,
}: {
  searchParams: Promise<ProgramPlansSearchParams>;
}) {
  return (
    <AdminProgramPlansPage
      searchParams={searchParams}
      basePath="/program-chair/program-plans"
    />
  );
}
