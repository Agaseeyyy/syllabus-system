import { AlertCircleIcon } from "lucide-react";

import {
  fetchProgramsForCourses,
  getInstructorCourses,
} from "@/actions/courses.action";
import { CoursesDataTable } from "./_components/courses-data-table";
import { AppPageShell } from "@/components/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Courses",
  description: "Manage your courses to create syllabi",
};

export const dynamic = "force-dynamic";

export default async function InstructorCoursesPage() {
  const [{ courses, error: loadError }, programs] = await Promise.all([
    getInstructorCourses(),
    fetchProgramsForCourses(),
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
