import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

import { AdminCoursesView } from "./admin-courses-view";
import { placeholderCourses } from "./loading-placeholders";
import type {
  CurriculumOption,
  InstructorOption,
} from "../types/curriculum";

const placeholderCurricula: CurriculumOption[] = [
  { id: "cur-1", name: "BSIT Curriculum", programId: "p-1", program: { id: "p-1", name: "BSIT" }, status: "APPROVED", createdById: null },
];

const placeholderInstructors: InstructorOption[] = [
  { id: "i-1", name: "Jane Doe", email: "jane@cspc.edu.ph", role: "Faculty" },
];

// Streaming skeleton shared by the admin/dean-staff/program-chair (main)/courses/loading.tsx.
// The empty filter state and `total` matching the placeholder rows are what the
// real page cannot render while the server fetch is still streaming.
export function CoursesLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <AdminCoursesView
          courses={placeholderCourses}
          total={placeholderCourses.length}
          page={1}
          pageSize={9}
          unassignedCount={0}
          curricula={placeholderCurricula}
          courseOptions={[]}
          instructors={placeholderInstructors}
          query=""
          curriculumFilter=""
          statusFilter=""
          sort=""
          mine={false}
          showMineFilter={false}
          basePath=""
          pendingRequests={[]}
          myRequests={[]}
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
