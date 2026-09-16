import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { ReviewQueueStats } from "@/modules/review/components/queue/review-queue-stats";
import { PendingApprovalsTable } from "@/modules/review/components/queue/pending-approvals-table";
import type { ReviewQueueItem } from "@/modules/review/types/queue";

const placeholderItems: ReviewQueueItem[] = Array.from({ length: 6 }, (_, i) => ({
  id: `loading-${i}`,
  facultyName: "Jane Doe",
  facultyPosition: "Faculty",
  facultyInitials: "JD",
  courseCode: "IT 101",
  courseTitle: "Introduction to Computing",
  submissionDate: "Aug 04, 2026",
  submissionTime: "7:36 AM",
  status: "Pending Review",
}));

export default function ReviewQueueLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <div className="flex flex-col gap-4">
          <ReviewQueueStats pendingCount={3} approvedYtdCount={1} />
          <PendingApprovalsTable
            items={placeholderItems}
            total={placeholderItems.length}
            page={1}
            pageSize={10}
            statusFilter="pending"
            query=""
            sort="desc"
            facultyFilter={null}
            programFilter={null}
            stats={{
              pendingCount: 3,
              underRevisionCount: 0,
              approvedYtdCount: 1,
              draftCount: 0,
            }}
          />
        </div>
      </PhantomSkeleton>
    </AppPageShell>
  );
}
