import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

import { RepositoryGrid } from "./repository-grid";
import { getRepositoryItems } from "../data/get-repository-items";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

// Presentation shared by every role's (main)/repository route. The record grid
// and its first-page fetch are identical across roles.
export async function RepositoryListView() {
  const [result, user] = await Promise.all([
    getRepositoryItems({ page: 1, limit: 12 }),
    requireUser(),
  ]);
  const canDelete = user.user.role === ROLES.ADMIN || user.user.role === ROLES.STAFF;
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
        canDelete={canDelete}
      />
    </AppPageShell>
  );
}
