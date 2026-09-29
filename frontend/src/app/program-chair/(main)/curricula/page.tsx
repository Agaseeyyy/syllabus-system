import type { Metadata } from "next";

import AdminCurriculaPage, {
  type CurriculaSearchParams,
} from "@/modules/courses/components/admin-curricula-page";

export const metadata: Metadata = {
  title: "Curricula | Program Chair",
  description: "Manage curricula",
};

export default function ProgramChairCurriculaPage({
  searchParams,
}: {
  searchParams: Promise<CurriculaSearchParams>;
}) {
  return (
    <AdminCurriculaPage
      searchParams={searchParams}
      basePath="/program-chair/curricula"
    />
  );
}
