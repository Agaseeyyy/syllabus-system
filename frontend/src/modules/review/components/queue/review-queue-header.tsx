import { Badge } from "@/shared/components/ui/badge";
import { CardTitle } from "@/shared/components/ui/card";
import {
  REVIEW_QUEUE_STATUS_TABS,
  type ReviewStatusFilter,
  type ReviewQueueStatsData,
} from "@/modules/review/types/queue";
import { ReviewQueueStatusTabs } from "@/modules/review/components/queue/review-queue-status-tabs";

/**
 * Server component: the review queue card header (title, awaiting-review
 * badge, and the status tabs). Only the toolbar below it needs client
 * interactivity.
 */
export function ReviewQueueHeader({
  statusFilter,
  stats,
  buildHref,
}: {
  statusFilter: ReviewStatusFilter;
  stats: ReviewQueueStatsData;
  buildHref: (overrides: Record<string, string | undefined>) => string;
}) {
  const counts: Record<ReviewStatusFilter, number> = {
    pending: stats.pendingCount,
    revision: stats.underRevisionCount,
    approved: stats.approvedYtdCount,
    all:
      stats.pendingCount +
      stats.underRevisionCount +
      stats.approvedYtdCount,
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <CardTitle className="text-base font-semibold text-foreground">
          Pending Approvals
        </CardTitle>
        {stats.pendingCount > 0 ? (
          <Badge
            variant="outline"
            className="rounded-full border-chart-3/30 bg-chart-3/10 px-2.5 py-0.5 text-xs font-semibold text-chart-3"
          >
            {stats.pendingCount} awaiting review
          </Badge>
        ) : null}
      </div>

      <ReviewQueueStatusTabs
        statusFilter={statusFilter}
        counts={counts}
        buildHref={buildHref}
      />
    </div>
  );
}

export { REVIEW_QUEUE_STATUS_TABS };
