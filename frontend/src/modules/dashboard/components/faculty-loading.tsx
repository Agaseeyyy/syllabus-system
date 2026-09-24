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
  assignedCourses: ["IT 101", "IT 112"],
  completedCourses: 1,
  totalCourses: 2,
  progress: 50,
}));

// Streaming skeleton for the dean-staff/program-chair faculty pages; queuePath is the
// role-specific review-queue route each page links into.
export function FacultyLoading({ queuePath }: { queuePath: string }) {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <FacultyManagementView faculty={placeholderFaculty} queuePath={queuePath} />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
