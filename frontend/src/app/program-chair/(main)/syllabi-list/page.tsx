import type { Metadata } from "next";
import { SyllabiDataTable } from "@/modules/syllabus/components/instructor-syllabus-list/syllabi-data-table";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Syllabi List | Program Chair",
  description: "View and manage all your course syllabi in one place.",
};

export default async function Page() {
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
