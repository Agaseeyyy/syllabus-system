import { Metadata } from "next";

import { FacultyManagementContent } from "@/app/_components/faculty-management-content";

export const metadata: Metadata = {
  title: "Faculty Management | Dean Staff",
  description: "Manage faculty members, assignments, and progress.",
};

export default function FacultyManagementPage() {
  return <FacultyManagementContent queuePath="/dean-staff/print-queue" />;
}
