import type { Metadata } from "next";

import AdminCurriculaPage, {
  type CurriculaSearchParams,
} from "@/modules/courses/components/admin-curricula-page";

export const metadata: Metadata = {
  title: "Curricula | Admin",
  description: "Manage curricula",
};

export default function AdminCurriculaRoute({
  searchParams,
}: {
  searchParams: Promise<CurriculaSearchParams>;
}) {
  return (
    <AdminCurriculaPage
      searchParams={searchParams}
      basePath="/admin/curricula"
    />
  );
}
