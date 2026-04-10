import { Metadata } from "next";

import { FacultyManagementView } from "./components/FacultyManagementView";

export const metadata: Metadata = {
  title: "Faculty Management | Program Chair",
  description:
    "Manage faculty members, assignments, and syllabus submission progress.",
};

export default function FacultyManagementPage() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <FacultyManagementView />
      </div>
    </div>
  );
}
