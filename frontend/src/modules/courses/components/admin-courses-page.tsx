import { AlertCircleIcon } from "lucide-react";

import { AdminCoursesView } from "@/modules/courses/components/admin-courses-view";
import { getAdminCourses } from "@/modules/courses/data/get-admin-courses";
import { getInstructors } from "@/modules/courses/data/get-instructors";
import { getPrograms } from "@/modules/courses/data/get-programs";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

export default async function AdminCoursesPage() {
  const [result, instructorsResult, programsResult] = await Promise.all([
    getAdminCourses(),
    getInstructors(),
    getPrograms(),
  ]);

  const courses = result.ok ? result.data.courses : [];
  const curricula = result.ok ? result.data.curricula : [];
  const loadError = result.ok ? null : result.error;

  const instructors = instructorsResult.ok ? instructorsResult.users : [];
  const instructorsLoadError = instructorsResult.ok ? null : instructorsResult.error;

  const programs = programsResult.ok ? programsResult.data : [];
  const programsLoadError = programsResult.ok ? null : programsResult.error;

  return (
    <AppPageShell>
      <div className="flex flex-col gap-4">
        {loadError ? (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>Unable to load courses</AlertTitle>
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        ) : null}

        {instructorsLoadError ? (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>Unable to load instructors</AlertTitle>
            <AlertDescription>{instructorsLoadError}</AlertDescription>
          </Alert>
        ) : null}

        {programsLoadError ? (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>Unable to load programs</AlertTitle>
            <AlertDescription>{programsLoadError}</AlertDescription>
          </Alert>
        ) : null}

        <AdminCoursesView
          courses={courses}
          curricula={curricula}
          instructors={instructors}
          programs={programs}
        />
      </div>
    </AppPageShell>
  );
}
