import type { Metadata } from "next";

import AdminProgramPlansPage, {
  type ProgramPlansSearchParams,
} from "@/modules/courses/components/admin-program-plans-page";

export const metadata: Metadata = {
  title: "Program Plans | Admin",
  description: "Manage program plans",
};

export default function AdminProgramPlansRoute({
  searchParams,
}: {
  searchParams: Promise<ProgramPlansSearchParams>;
}) {
  return (
    <AdminProgramPlansPage
      searchParams={searchParams}
      basePath="/admin/program-plans"
    />
  );
}
