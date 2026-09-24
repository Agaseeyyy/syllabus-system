import { CreateSyllabusWizard } from "@/modules/syllabus/components/create-syllabus/create-syllabus-wizard";
import type { Course } from "@/modules/syllabus/types/wizard";
import { getAssignedCoursesForCreation } from "@/modules/courses/data/get-assigned-courses-for-creation";
import { getTemplates } from "@/modules/templates/data/get-templates";
import { getSettings } from "@/modules/settings/data/get-settings";

/**
 * Body of both the instructor and program-chair create-syllabus routes. The two
 * pages are identical apart from their metadata, so the fetch orchestration and
 * wizard render live here once; each route keeps only its own `export const
 * metadata` and forwards the search-param preselections.
 */
export async function CreateSyllabusContent({
  curriculumId,
  templateId,
}: {
  curriculumId?: string;
  templateId?: string;
}) {
  const settingsResult = await getSettings();
  // An unset academic year means the term was never configured, so nothing is filtered.
  const activeSemester =
    settingsResult.ok && settingsResult.data.academicYear
      ? settingsResult.data.semester
      : null;

  const [templatesResult, coursesResult] = await Promise.all([
    getTemplates(),
    getAssignedCoursesForCreation(activeSemester),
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
      "Failed to load courses for create-syllabus page:",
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
