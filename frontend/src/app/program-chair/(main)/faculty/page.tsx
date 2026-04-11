import { Metadata } from "next";
import { AppPageShell } from "@/components/app-page-shell";

import { FacultyManagementView } from "./components/FacultyManagementView";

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
