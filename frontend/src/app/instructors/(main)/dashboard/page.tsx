import type { Metadata } from "next";

import InstructorDashboard from "@/modules/dashboard/components/InstructorDashboard";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Overview of syllabus",
};

export default function InstructorDashboardPage() {
  return <InstructorDashboard />;
}
