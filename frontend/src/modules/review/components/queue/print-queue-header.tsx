import { Badge } from "@/shared/components/ui/badge";
import { CardTitle } from "@/shared/components/ui/card";
import {
  CHECK_STATUS_TABS,
  type CheckStatusFilter,
} from "@/shared/types/dean-staff";
import { PrintQueueStatusTabs } from "@/modules/review/components/queue/print-queue-status-tabs";

/**
 * Server component: the print queue card header (title, awaiting-check badge,
 * and the status tabs). Only the toolbar below it needs client interactivity.
 */
export function PrintQueueHeader({
  statusFilter,
  pendingCheck,
  counts,
  buildHref,
}: {
  statusFilter: CheckStatusFilter;
  pendingCheck: number;
  counts: Record<CheckStatusFilter, number>;
  buildHref: (overrides: Record<string, string | undefined>) => string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <CardTitle className="text-base font-semibold text-foreground">
            Print Queue
          </CardTitle>
          {pendingCheck > 0 ? (
            <Badge
              variant="outline"
              className="rounded-full border-chart-3/30 bg-chart-3/10 px-2.5 py-0.5 text-xs font-semibold text-chart-3"
            >
              {pendingCheck} awaiting check
            </Badge>
          ) : null}
        </div>
      </div>

      <PrintQueueStatusTabs
        statusFilter={statusFilter}
        counts={counts}
        buildHref={buildHref}
      />
    </div>
  );
}

export { CHECK_STATUS_TABS };
