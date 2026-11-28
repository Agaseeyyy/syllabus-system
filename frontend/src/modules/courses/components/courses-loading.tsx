import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

import { AdminCoursesView } from "./admin-courses-view";
import { placeholderCourses } from "./loading-placeholders";
import type {
  ProgramPlanOption,
  InstructorOption,
} from "../types/program-plan";

const placeholderProgramPlans: ProgramPlanOption[] = [
  { id: "cur-1", name: "BSIT Program", programId: "p-1", program: { id: "p-1", name: "BSIT" } },
];

const placeholderInstructors: InstructorOption[] = [
  { id: "i-1", name: "Jane Doe", email: "jane@cspc.edu.ph", role: "Faculty" },
];

// Streaming skeleton shared by the admin/dean-staff/program-chair (main)/courses/loading.tsx.
// The empty filter state and `total` matching the placeholder rows are what the
// real page cannot render while the server fetch is still streaming.
export function CoursesLoading({
  showStats = true,
  showProgramFilter = true,
}: {
  showStats?: boolean;
  showProgramFilter?: boolean;
}) {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <AdminCoursesView
          courses={placeholderCourses}
          total={placeholderCourses.length}
          page={1}
          pageSize={9}
          unassignedCount={0}
          programPlans={placeholderProgramPlans}
          courseOptions={[]}
          instructors={placeholderInstructors}
          query=""
          programPlanFilter=""
          sort=""
          mine={false}
          showMineFilter={false}
          showStats={showStats}
          showProgramFilter={showProgramFilter}
          basePath=""
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
