import type { Metadata } from "next";

import { InstructorCoursesView } from "@/modules/courses/components/instructor-courses-view";
import { getInstructorCourses } from "@/modules/courses/data/get-courses";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { AlertCircleIcon } from "lucide-react";

export const metadata: Metadata = {
  title: "Courses",
  description: "View your assigned courses",
};

export default async function InstructorCoursesPage() {
  const result = await getInstructorCourses();

  const courses = result.ok ? result.data.courses : [];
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
        <InstructorCoursesView courses={courses} />
      </div>
    </AppPageShell>
  );
}
