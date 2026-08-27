import type { Metadata } from "next";

import { InstructorCoursesView } from "@/modules/courses/components/instructor-courses-view";
import { getInstructorCourses } from "@/modules/courses/data/get-instructor-courses";
import { getAdminCourses } from "@/modules/courses/data/get-admin-courses";
import { getInstructors } from "@/modules/courses/data/get-instructors";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { AlertCircleIcon } from "lucide-react";

export const metadata: Metadata = {
  title: "Courses",
  description: "View and manage your assigned courses",
};

function getCurrentAcademicYear() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed
  return month >= 5 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

export default async function InstructorCoursesPage() {
  const [coursesResult, syllabiResult, adminCoursesResult, instructorsResult] = await Promise.all([
    getInstructorCourses(),
    getSyllabusList(),
    getAdminCourses(),
    getInstructors(),
  ]);

  const courses = coursesResult.ok ? coursesResult.data.courses : [];
  const syllabi = syllabiResult.ok ? syllabiResult.data : [];
  const curricula = adminCoursesResult.ok ? adminCoursesResult.data.curricula : [];
  const instructors = instructorsResult.ok ? instructorsResult.users : [];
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
          curricula={curricula}
          instructors={instructors}
          currentAcademicYear={getCurrentAcademicYear()}
        />
      </div>
    </AppPageShell>
  );
}
