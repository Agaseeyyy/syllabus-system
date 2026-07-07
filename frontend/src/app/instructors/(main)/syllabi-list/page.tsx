import type { Metadata } from "next";
import { SyllabiDataTable } from "@/modules/syllabus/components/instructor-syllabus-list/SyllabiDataTable";
import { AppPageShell } from "@/shared/components/app-page-shell";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";

export const metadata: Metadata = {
  title: "Syllabi List",
  description: "List of syllabi",
};

export default async function Page() {
  const syllabi = await getSyllabusList();

  return (
    <AppPageShell>
      <SyllabiDataTable data={syllabi} />
    </AppPageShell>
  );
}
