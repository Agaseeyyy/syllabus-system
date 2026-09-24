import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { InstructorCoursesView } from "@/modules/courses/components/instructor-courses-view";
import type { InstructorCourse } from "@/modules/courses/types/course";

const placeholderCourses: InstructorCourse[] = Array.from({ length: 6 }, (_, i) => ({
  id: `loading-${i}`,
  courseCode: "IT 101",
  title: "Introduction to Computing",
  units: 3,
  classes: [{ type: "Lecture", hours: 3 }],
  curriculum: [
    {
      id: `cur-${i}`,
      curriculumId: "cur-1",
      courseId: `loading-${i}`,
      yearLevel: [1],
      semester: "1st Semester",
      courseDescription: null,
      curriculum: { id: "cur-1", name: "BSIT Curriculum" },
      instructors: [{ id: "i-1", name: "Jane Doe", email: "jane@cspc.edu.ph" }],
    },
  ],
}));

export default function CoursesLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="h-9 w-full sm:w-44 rounded-md bg-muted/50" />
          <div className="h-9 w-full sm:w-56 rounded-md bg-muted/50" />
          <div className="h-9 w-full sm:w-40 rounded-md bg-muted/50" />
        </div>
        <InstructorCoursesView
          courses={placeholderCourses}
          syllabi={[]}
          currentAcademicYear="2025-2026"
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
