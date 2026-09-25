import { CreateSyllabusWizard } from "@/modules/syllabus/components/create-syllabus/create-syllabus-wizard";
import type { Course } from "@/modules/syllabus/types/wizard";
import { getAssignedCoursesForCreation } from "@/modules/courses/data/get-assigned-courses-for-creation";
import { getCurricula } from "@/modules/courses/data/get-curricula";
import { getTemplates } from "@/modules/templates/data/get-templates";
import { getRepositories } from "@/modules/repository/data/get-repositories";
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

  const [templatesResult, coursesResult, repositoriesResult, curriculaResult] =
    await Promise.all([
      getTemplates(),
      getAssignedCoursesForCreation(activeSemester),
      getRepositories({ paginate: false }),
      getCurricula(),
    ]);

  const templates = templatesResult.ok ? templatesResult.data.templates : [];

  if (!templatesResult.ok) {
    console.error(
      "Failed to load templates for create-syllabus page:",
      templatesResult.error,
    );
  }

  const repositoryItems = repositoriesResult.ok ? repositoriesResult.data.items : [];

  if (!repositoriesResult.ok) {
    console.error(
      "Failed to load repository syllabi for create-syllabus page:",
      repositoriesResult.error,
    );
  }

  const courses: Course[] = coursesResult.ok ? coursesResult.data : [];

  if (!coursesResult.ok) {
    console.error(
      "Failed to load courses for create-syllabus page:",
      coursesResult.error,
    );
  }

  const curricula = curriculaResult.ok ? curriculaResult.data : [];

  if (!curriculaResult.ok) {
    console.error(
      "Failed to load curricula for create-syllabus page:",
      curriculaResult.error,
    );
  }

  return (
    <CreateSyllabusWizard
      courses={courses}
      templates={templates}
      repositoryItems={repositoryItems}
      curricula={curricula}
      curriculumId={curriculumId}
      templateId={templateId}
    />
  );
}
