import type { Metadata } from "next";
import { SyllabiDataTable } from "@/modules/syllabus/components/instructor-syllabus-list/syllabi-data-table";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";

export function syllabiListMetadata(titleSuffix: string): Metadata {
  return {
    title: `Syllabi List | ${titleSuffix}`,
    description: "View and manage all your course syllabi in one place.",
  };
}

/** Body shared by the instructor and program-chair syllabi-list routes; only the metadata suffix differs. */
export async function SyllabiListPage() {
  const result = await getSyllabusList();
  const syllabi = result.ok ? result.data : [];

  if (!result.ok) {
    console.error("Failed to load syllabus list:", result.error);
  }

  return (
    <AppPageShell>
      <SyllabiDataTable data={syllabi} />
    </AppPageShell>
  );
}
