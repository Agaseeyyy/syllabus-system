import { Badge } from "@/shared/components/ui/badge";
import { CardTitle } from "@/shared/components/ui/card";
import {
  REVIEW_QUEUE_STATUS_TABS,
  type ReviewStatusFilter,
  type ReviewQueueStatsData,
} from "@/modules/review/types/queue";
import { QueueStatusTabs } from "@/modules/review/components/queue/queue-status-tabs";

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
        <CardTitle>
          Pending Approvals
        </CardTitle>
        {stats.pendingCount > 0 ? (
          <Badge
            variant="outline"
            tint="chart-3"
            size="pill"
            semibold
            className="hidden sm:inline-flex"
          >
            {stats.pendingCount} awaiting review
          </Badge>
        ) : null}
      </div>

      <QueueStatusTabs
        tabs={REVIEW_QUEUE_STATUS_TABS}
        statusFilter={statusFilter}
        counts={counts}
        buildHref={buildHref}
      />
    </div>
  );
}
