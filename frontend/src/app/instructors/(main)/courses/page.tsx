import type { Metadata } from "next";

import { InstructorCoursesView } from "@/modules/courses/components/instructor-courses-view";
import { getInstructorCourses } from "@/modules/courses/data/get-instructor-courses";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { AlertCircleIcon } from "lucide-react";

export const metadata: Metadata = {
  title: "Courses",
  description: "View your assigned courses",
};

function getCurrentAcademicYear() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed
  return month >= 5 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

export default async function InstructorCoursesPage() {
  const [coursesResult, syllabiResult] = await Promise.all([
    getInstructorCourses(),
    getSyllabusList(),
  ]);

  const courses = coursesResult.ok ? coursesResult.data.courses : [];
  const syllabi = syllabiResult.ok ? syllabiResult.data : [];
  const loadError = coursesResult.ok ? null : coursesResult.error;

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
        <InstructorCoursesView
          courses={courses}
          syllabi={syllabi}
          currentAcademicYear={getCurrentAcademicYear()}
        />
      </div>
    </AppPageShell>
  );
}
