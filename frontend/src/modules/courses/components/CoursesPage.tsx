import { AlertCircleIcon } from "lucide-react";

import { CoursesDataTable } from "@/modules/courses/components/CoursesDataTable";
import { getInstructorCourses } from "@/modules/courses/data/get-courses";
import { AppPageShell } from "@/shared/components/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

export default async function CoursesPage() {
  const [{ courses, programs, error: loadError }] = await Promise.all([
    getInstructorCourses(),
  ]);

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
