import type { Metadata } from "next";

import InstructorDashboard from "@/modules/dashboard/components/instructor-dashboard";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Dashboard | Instructor",
  description: "Overview of syllabus",
};

export default function InstructorDashboardPage() {
  return <InstructorDashboard />;
}
