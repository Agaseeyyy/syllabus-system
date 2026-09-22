import type { Metadata } from "next";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { RepositoryGrid } from "@/modules/repository/components/repository-grid";
import { getRepositoryItems } from "@/modules/repository/data/get-repository-items";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Repository | Admin",
  description: "View all past syllabi for reference",
};

export default async function AdminRepositoryPage() {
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
