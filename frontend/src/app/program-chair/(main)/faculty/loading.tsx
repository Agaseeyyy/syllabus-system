import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { FacultyManagementView } from "@/modules/dashboard/components/faculty-management-view";
import type { FacultyMember } from "@/shared/types/faculty";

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

export default function FacultyLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <FacultyManagementView
          faculty={placeholderFaculty}
          queuePath="/program-chair/review-queue"
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
