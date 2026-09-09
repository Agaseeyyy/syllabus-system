import { Metadata } from "next";
import { FileQuestion } from "lucide-react";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

import { FacultyManagementView } from "@/modules/dashboard/components/faculty-management-view";
import { getFaculty } from "@/modules/dashboard/data/get-faculty";
import { requireUser } from "@/modules/auth";

export const metadata: Metadata = {
  title: "Faculty Management | Program Chair",
  description:
    "Manage faculty members, assignments, and syllabus submission progress.",
};

export default async function FacultyManagementPage() {
  const session = await requireUser();
  const result = await getFaculty();

  if (!result.ok) {
    return (
      <AppPageShell>
        <Empty className="py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileQuestion className="size-4" />
            </EmptyMedia>
            <EmptyTitle>Could not load faculty</EmptyTitle>
            <EmptyDescription>{result.error}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </AppPageShell>
    );
  }

  return (
    <AppPageShell>
      <FacultyManagementView faculty={result.data} viewerRole={session.user.role} />
    </AppPageShell>
  );
}
