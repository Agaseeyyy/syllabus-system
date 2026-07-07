import { AlertCircleIcon } from "lucide-react";

import { CoursesDataTable } from "@/modules/courses/components/courses-data-table";
import { getInstructorCourses } from "@/modules/courses/data/get-courses";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

export default async function CoursesPage() {
  const result = await getInstructorCourses();

  const courses = result.ok ? result.data.courses : [];
  const programs = result.ok ? result.data.programs : [];
  const loadError = result.ok ? null : result.error;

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

        <CoursesDataTable data={courses} programs={programs} />
      </div>
    </AppPageShell>
  );
}
