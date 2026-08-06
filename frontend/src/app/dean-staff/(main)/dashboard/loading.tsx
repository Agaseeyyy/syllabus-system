import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import DeanStaffDashboard from "@/modules/dashboard/components/dean-staff-dashboard";
import type { DeanStaffCounts } from "@/modules/dashboard/data/get-dean-staff-dashboard";
import type { DeanStaffQueueItem } from "@/shared/types/dean-staff";

const placeholderCounts: DeanStaffCounts = {
  pendingCheck: 3,
  checkedThisWeek: 1,
  returnedThisWeek: 1,
  inPrintQueue: 3,
};

const placeholderItems: DeanStaffQueueItem[] = Array.from({ length: 3 }, (_, i) => ({
  id: `loading-${i}`,
  courseCode: "IT 101",
  courseTitle: "Introduction to Computing",
  facultyName: "Jane Doe",
  facultyInitials: "JD",
  program: "BSIT",
  approvalDate: "Aug 04, 2026",
  checkStatus: "Awaiting Check",
  dashboardStatus: "PC Approved",
  dashboardActions: ["preview"],
  queueActions: ["preview"],
}));

export default function DeanStaffDashboardLoading() {
  return (
    <PhantomSkeleton>
      <DeanStaffDashboard counts={placeholderCounts} items={placeholderItems} />
    </PhantomSkeleton>
  );
}
