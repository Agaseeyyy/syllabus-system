import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

import { RepositoryGrid } from "./repository-grid";
import type { RepositoryItem } from "../types/repository";

// A literal rather than new Date(): a module-scope clock read fails the build under Cache Components.
const placeholderItems: RepositoryItem[] = Array.from({ length: 8 }, (_, i) => ({
  id: `loading-${i}`,
  createdAt: "2025-01-01T00:00:00.000Z",
  courseCode: "IT 101",
  title: "Introduction to Computing",
  semester: "1st Semester",
  academicYear: "2025-2026",
  archived: false,
  status: "In Repository",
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

// Streaming skeleton shared by every role's (main)/repository/loading.tsx.
export function RepositoryListLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <RepositoryGrid
          items={placeholderItems}
          academicYears={["All Years"]}
          programs={["All Programs"]}
          instructors={["All Instructors"]}
          canDelete={false}
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
