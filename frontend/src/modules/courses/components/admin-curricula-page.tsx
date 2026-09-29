import { AlertCircleIcon } from "lucide-react";

import { AdminCurriculaView } from "@/modules/courses/components/admin-curricula-view";
import { getAdminCourses } from "@/modules/courses/data/get-admin-courses";
import { getPrograms } from "@/modules/courses/data/get-programs";
import type { CurriculumEditTarget } from "@/modules/courses/types/curriculum";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

export default async function AdminCurriculaPage() {
  const [result, programsResult] = await Promise.all([
    getAdminCourses(),
    getPrograms(),
  ]);

  const courses = result.ok ? result.data.courses : [];
  const curricula: CurriculumEditTarget[] = result.ok
    ? result.data.curricula.map((curriculum) => ({
        ...curriculum,
        entries: result.data.courses.flatMap((course) =>
          course.curriculum
            .filter((entry) => entry.curriculumId === curriculum.id)
            .map((entry) => ({
              courseId: course.id,
              yearLevel: entry.yearLevel,
              semester: entry.semester,
              courseDescription: entry.courseDescription ?? null,
              prerequisites: entry.prerequisites ?? null,
              corequisites: entry.corequisites ?? null,
            })),
        ),
      }))
    : [];
  const loadError = result.ok ? null : result.error;

  const programs = programsResult.ok ? programsResult.data : [];

  return (
    <AppPageShell>
      <div className="flex flex-col gap-4">
        {loadError ? (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>Unable to load curricula</AlertTitle>
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        ) : null}

        <AdminCurriculaView
          courses={courses}
          curricula={curricula}
          programs={programs}
        />
      </div>
    </AppPageShell>
  );
}
