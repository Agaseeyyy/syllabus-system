import { Metadata } from "next";
import { ProgramChairPageShell } from "@/components/program-chair-page-shell";

import { FacultyManagementView } from "./components/FacultyManagementView";

export const metadata: Metadata = {
  title: "Faculty Management | Program Chair",
  description:
    "Manage faculty members, assignments, and syllabus submission progress.",
};

export default function FacultyManagementPage() {
  return (
    <ProgramChairPageShell>
      <FacultyManagementView />
    </ProgramChairPageShell>
  );
}
