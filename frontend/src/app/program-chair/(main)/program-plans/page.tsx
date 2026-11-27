import type { Metadata } from "next";

import AdminProgramPlansPage, {
  type ProgramPlansSearchParams,
} from "@/modules/courses/components/admin-program-plans-page";

export const metadata: Metadata = {
  title: "Program Plans | Program Chair",
  description: "Manage program plans",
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
