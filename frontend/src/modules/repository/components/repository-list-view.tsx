import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

import { RepositoryGrid } from "./repository-grid";
import { getRepositoryItems } from "../data/get-repository-items";

// Presentation shared by every role's (main)/repository route. The record grid
// and its first-page fetch are identical across roles.
export async function RepositoryListView() {
  const result = await getRepositoryItems({ page: 1, limit: 12 });
  const pagination = result.ok
    ? result.data.pagination
    : {
        items: [],
        total: 0,
        page: 1,
        limit: 12,
        totalPages: 1,
        hasMore: false,
      };
  const academicYears = result.ok ? result.data.academicYears : ["All Years"];
  const programs = result.ok ? result.data.programs : ["All Programs"];
  const instructors = result.ok
    ? result.data.instructors
    : ["All Instructors"];

  if (!result.ok) {
    console.error("Failed to load repository items:", result.error);
  }

  return (
    <AppPageShell>
      <RepositoryGrid
        initialPagination={pagination}
        academicYears={academicYears}
        programs={programs}
        instructors={instructors}
      />
    </AppPageShell>
  );
}
