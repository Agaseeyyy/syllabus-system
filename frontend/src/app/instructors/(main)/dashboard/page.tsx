import type { Metadata } from "next";

import InstructorDashboard from "@/modules/dashboard/components/instructor-dashboard";

export const metadata: Metadata = {
  title: "Dashboard | Instructor",
  description: "Overview of syllabus",
};

export default function InstructorDashboardPage() {
  return <InstructorDashboard />;
}
