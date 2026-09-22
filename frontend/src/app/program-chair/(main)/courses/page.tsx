import type { Metadata } from "next";

import AdminCoursesPage from "@/modules/courses/components/admin-courses-page";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Courses | Program Chair",
  description: "Manage courses and curricula",
};

export default function ProgramChairCoursesPage() {
  return <AdminCoursesPage />;
}
