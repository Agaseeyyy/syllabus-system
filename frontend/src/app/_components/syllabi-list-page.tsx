import type { Metadata } from "next";
import { SyllabiDataTable } from "@/modules/syllabus/components/instructor-syllabus-list/syllabi-data-table";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";
import { getCurricula } from "@/modules/courses/data/get-curricula";
import { getRepositories } from "@/modules/repository/data/get-repositories";
import { getTemplates } from "@/modules/templates/data/get-templates";

export function syllabiListMetadata(titleSuffix: string): Metadata {
  return {
    title: `Syllabi List | ${titleSuffix}`,
    description: "View and manage all your course syllabi in one place.",
  };
}

/** Body shared by the instructor and program-chair syllabi-list routes; only the metadata suffix differs. */
export async function SyllabiListPage() {
  const [result, repositoriesResult, templatesResult, curriculaResult] =
    await Promise.all([
      getSyllabusList(),
      getRepositories({ paginate: false }),
      getTemplates(),
      getCurricula(),
    ]);
  const syllabi = result.ok ? result.data : [];
  const repositoryItems = repositoriesResult.ok ? repositoriesResult.data.items : [];
  const templates = templatesResult.ok ? templatesResult.data.templates : [];
  const curricula = curriculaResult.ok ? curriculaResult.data : [];

  if (!result.ok) {
    console.error("Failed to load syllabus list:", result.error);
  }

  if (!repositoriesResult.ok) {
    console.error("Failed to load repository syllabi:", repositoriesResult.error);
  }

  if (!curriculaResult.ok) {
    console.error("Failed to load curricula:", curriculaResult.error);
  }

  if (!templatesResult.ok) {
    console.error("Failed to load templates:", templatesResult.error);
  }

  return (
    <AppPageShell>
      <SyllabiDataTable
        data={syllabi}
        repositoryItems={repositoryItems}
        templates={templates}
        curricula={curricula}
      />
    </AppPageShell>
  );
}
