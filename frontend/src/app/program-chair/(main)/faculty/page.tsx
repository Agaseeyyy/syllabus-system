import { Metadata } from "next";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

import { FacultyManagementView } from "@/modules/dashboard/components/faculty-management-view";

export const metadata: Metadata = {
  title: "Faculty Management | Program Chair",
  description:
    "Manage faculty members, assignments, and syllabus submission progress.",
};

export default function FacultyManagementPage() {
  return (
    <AppPageShell>
      <FacultyManagementView />
    </AppPageShell>
  );
}
