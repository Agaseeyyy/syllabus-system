import { AlertCircleIcon } from "lucide-react";

import { CoursesDataTable } from "./_components/courses-data-table";
import { AppPageShell } from "@/components/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Metadata } from "next";
import { getInstructorCourses } from "@/data/course/get-courses";

export const metadata: Metadata = {
  title: "Courses",
  description: "Manage your courses to create syllabi",
};

export default async function InstructorCoursesPage() {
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
