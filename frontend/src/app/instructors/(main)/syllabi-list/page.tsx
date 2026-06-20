import type { Metadata } from "next";
import { SyllabiDataTable } from "./components/SyllabiDataTable";
import { AppPageShell } from "@/components/app-page-shell";
import { getSyllabusList } from "@/data/syllabi-list/get-syllabus-list";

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
