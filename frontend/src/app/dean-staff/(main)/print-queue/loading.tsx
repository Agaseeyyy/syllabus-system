import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { FinalizationQueueTable } from "@/modules/review/components/queue/finalization-queue-table";
import { FinalizationQueueNotes } from "@/modules/review/components/queue/finalization-queue-notes";
import type { DeanStaffQueueItem } from "@/shared/types/dean-staff";

const placeholderItems: DeanStaffQueueItem[] = Array.from({ length: 5 }, (_, i) => ({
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

export default function PrintQueueLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <div className="flex flex-col gap-6">
          <FinalizationQueueTable
            items={placeholderItems}
            total={placeholderItems.length}
            page={1}
            pageSize={5}
            pendingCheck={3}
            programs={["BSIT"]}
            query=""
            selectedProgram="all"
            statusFilter="pending"
            header={
              <div className="flex flex-col gap-4">
                <div className="h-5 w-40 animate-pulse rounded bg-muted" />
                <div className="h-9 w-72 animate-pulse rounded-lg bg-muted" />
              </div>
            }
          />
          <FinalizationQueueNotes />
        </div>
      </PhantomSkeleton>
    </AppPageShell>
  );
}
