import { Metadata } from "next";

import { FacultyManagementContent } from "@/app/_components/faculty-management-content";

export const metadata: Metadata = {
  title: "Faculty Management | Program Chair",
  description:
    "Manage faculty members, assignments, and syllabus submission progress.",
};

export default function FacultyManagementPage() {
  return <FacultyManagementContent queuePath="/program-chair/review-queue" />;
}
