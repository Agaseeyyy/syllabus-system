import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { RepositoryGrid } from "@/modules/repository/components/repository-grid";
import type { RepositoryItem } from "@/modules/repository/types/repository";

const placeholderItems: RepositoryItem[] = Array.from({ length: 8 }, (_, i) => ({
  id: `loading-${i}`,
  createdAt: new Date().toISOString(),
  courseCode: "IT 101",
  title: "Introduction to Computing",
  semester: "1st Semester",
  academicYear: "2025-2026",
  archived: false,
  status: "Archived",
  programs: [{ id: "p-1", name: "BSIT" }],
  instructors: [
    {
      id: "i-1",
      name: "Jane Doe",
      instructorInitials: "JD",
      instructorColor: "primary",
    },
  ],
}));

export default function RepositoryLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <RepositoryGrid
          items={placeholderItems}
          academicYears={["All Years"]}
          programs={["All Programs"]}
          instructors={["All Instructors"]}
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
