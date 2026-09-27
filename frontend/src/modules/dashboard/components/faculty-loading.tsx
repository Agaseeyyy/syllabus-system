import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import type { FacultyMember } from "@/shared/types/faculty";

import { FacultyManagementView } from "./faculty-management-view";

const placeholderFaculty: FacultyMember[] = Array.from({ length: 5 }, (_, i) => ({
  id: `loading-${i}`,
  initials: "JD",
  name: "Jane Doe",
  email: "jane@cspc.edu.ph",
  role: "Faculty",
  programId: null,
  assignedCourses: ["IT 101", "IT 112"],
  completedCourses: 1,
  totalCourses: 2,
  progress: 50,
}));

// Streaming skeleton for the dean-staff/program-chair faculty pages; queuePath is the
// role-specific review-queue route each page links into, and canManage mirrors
// the page's own value so the placeholder cells match the real ones.
export function FacultyLoading({
  queuePath,
  canManage,
}: {
  queuePath: string;
  canManage: boolean;
}) {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <FacultyManagementView
          faculty={placeholderFaculty}
          queuePath={queuePath}
          canManage={canManage}
          programs={[]}
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
