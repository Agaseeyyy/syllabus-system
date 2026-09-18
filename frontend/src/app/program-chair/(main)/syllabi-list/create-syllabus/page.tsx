import type { Metadata } from "next";
import { CreateSyllabusWizard } from "@/modules/syllabus/components/create-syllabus/create-syllabus-wizard";
import type { Course } from "@/modules/syllabus/types/wizard";
import { getProgramChairCoursesForCreation } from "@/modules/courses/data/get-program-chair-courses-for-creation";
import { getTemplates } from "@/modules/templates/data/get-templates";
import { getSettings } from "@/modules/settings/data/get-settings";

export const metadata: Metadata = {
  title: "Create Syllabus | Program Chair",
  description: "Create a new syllabus from templates or from scratch.",
};

export default async function CreateSyllabusPage({
  searchParams,
}: {
  searchParams: Promise<{ curriculumId?: string; templateId?: string }>;
}) {
  const { curriculumId, templateId } = await searchParams;

  const settingsResult = await getSettings();
  // An unset academic year means the term was never configured, so nothing is filtered.
  const activeSemester =
    settingsResult.ok && settingsResult.data.academicYear
      ? settingsResult.data.semester
      : null;

  const [templatesResult, coursesResult] = await Promise.all([
    getTemplates(),
    getProgramChairCoursesForCreation(activeSemester),
  ]);

  const templates = templatesResult.ok ? templatesResult.data.templates : [];

  if (!templatesResult.ok) {
    console.error(
      "Failed to load templates for create-syllabus page:",
      templatesResult.error,
    );
  }

  const courses: Course[] = coursesResult.ok ? coursesResult.data : [];

  if (!coursesResult.ok) {
    console.error(
      "Failed to load instructor courses for create-syllabus page:",
      coursesResult.error,
    );
  }

  return (
    <CreateSyllabusWizard
      courses={courses}
      templates={templates}
      curriculumId={curriculumId}
      templateId={templateId}
    />
  );
}
