import type { Metadata } from "next";

import AdminCurriculaPage from "@/modules/courses/components/admin-curricula-page";

export const metadata: Metadata = {
  title: "Curricula | Admin",
  description: "Manage curricula",
};

export default function AdminCurriculaRoute() {
  return <AdminCurriculaPage />;
}
