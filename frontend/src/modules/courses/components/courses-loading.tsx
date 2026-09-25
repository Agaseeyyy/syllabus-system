import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

import { AdminCoursesView } from "./admin-courses-view";
import { placeholderCourses } from "./loading-placeholders";
import type {
  CurriculumOption,
  InstructorOption,
} from "../types/curriculum";

const placeholderCurricula: CurriculumOption[] = [
  { id: "cur-1", name: "BSIT Curriculum", programId: "p-1", program: { id: "p-1", name: "BSIT" } },
];

const placeholderInstructors: InstructorOption[] = [
  { id: "i-1", name: "Jane Doe", email: "jane@cspc.edu.ph", role: "Faculty" },
];

// Streaming skeleton shared by the admin/dean-staff/program-chair (main)/courses/loading.tsx.
export function CoursesLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <AdminCoursesView
          courses={placeholderCourses}
          curricula={placeholderCurricula}
          instructors={placeholderInstructors}
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
