import type { Metadata } from "next";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { RepositoryGrid } from "@/modules/repository/components/repository-grid";
import { getRepositoryItems } from "@/modules/repository/data/get-repository-items";

export const metadata: Metadata = {
  title: "Repository | Program Chair",
  description: "View all past syllabi for reference",
};

export default async function RepositoryPage() {
  const result = await getRepositoryItems();
  const items = result.ok ? result.data.items : [];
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
        items={items}
        academicYears={academicYears}
        programs={programs}
        instructors={instructors}
      />
    </AppPageShell>
  );
}
