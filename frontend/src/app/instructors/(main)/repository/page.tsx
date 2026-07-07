import type { Metadata } from "next";
import { AppPageShell } from "@/shared/components/app-page-shell";
import { ArchiveGrid } from "@/modules/repository/components/RepositoryGrid";
import { getRepositoryItems } from "@/modules/repository/data/get-repository-items";

export const metadata: Metadata = {
  title: "Repository",
  description: "View all past syllabi for reference",
};

export default async function RepositoryPage() {
  const { items, academicYears, programs, instructors } =
    await getRepositoryItems();

  return (
    <AppPageShell>
      <ArchiveGrid
        items={items}
        academicYears={academicYears}
        programs={programs}
        instructors={instructors}
      />
    </AppPageShell>
  );
}
