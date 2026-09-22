import type { Metadata } from "next";

import AdminCurriculaPage from "@/modules/courses/components/admin-curricula-page";

export const metadata: Metadata = {
  title: "Curricula | Program Chair",
  description: "Manage curricula",
};

export default function ProgramChairCurriculaPage() {
  return <AdminCurriculaPage />;
}
