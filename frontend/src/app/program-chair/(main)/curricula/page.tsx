import type { Metadata } from "next";

import AdminCurriculaPage from "@/modules/courses/components/admin-curricula-page";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Curricula | Program Chair",
  description: "Manage curricula",
};

export default function ProgramChairCurriculaPage() {
  return <AdminCurriculaPage />;
}
