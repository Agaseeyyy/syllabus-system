import type { Metadata } from "next";
import { SyllabiDataTable } from "@/modules/syllabus/components/instructor-syllabus-list/syllabi-data-table";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";
import { getCurricula } from "@/modules/courses/data/get-curricula";
import { getTemplates } from "@/modules/templates/data/get-templates";
import { requireUser } from "@/shared/lib/auth/require-user";

export function syllabiListMetadata(titleSuffix: string): Metadata {
  return {
    title: `Syllabi List | ${titleSuffix}`,
    description: "View course syllabi across programs and academic terms.",
  };
}

/** Shared all-term syllabus list; only route metadata differs by role. */
export async function SyllabiListPage() {
  const user = await requireUser();
  const [result, templatesResult, curriculaResult] = await Promise.all([
    getSyllabusList(true),
    getTemplates(),
    getCurricula(),
  ]);
  const syllabi = result.ok ? result.data : [];
  const templates = templatesResult.ok ? templatesResult.data.templates : [];
  const curricula = curriculaResult.ok ? curriculaResult.data : [];

  if (!result.ok) {
    console.error("Failed to load syllabus list:", result.error);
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
        templates={templates}
        curricula={curricula}
        currentUserId={user.user.id}
      />
    </AppPageShell>
  );
}
