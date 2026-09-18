import Link from "next/link";

import { cn } from "@/shared/utils/utils";
import {
  CHECK_STATUS_TABS,
  type CheckStatusFilter,
} from "@/shared/types/dean-staff";

/**
 * Server component: renders the Awaiting Check / Checked / All tabs for the
 * print queue. Links carry every active filter so tab switches are full
 * server navigations (the interactive bits stay in the client table).
 */
export function PrintQueueStatusTabs({
  statusFilter,
  counts,
  buildHref,
}: {
  statusFilter: CheckStatusFilter;
  counts: Record<CheckStatusFilter, number>;
  buildHref: (overrides: Record<string, string | undefined>) => string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border/70 bg-card/50 p-1">
      {CHECK_STATUS_TABS.map((tab) => {
        const active = statusFilter === tab.value;
        return (
          <Link
            key={tab.value}
            href={buildHref({
              status: tab.value !== "pending" ? tab.value : undefined,
              page: undefined,
            })}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {tab.label}
            <span className="ml-1.5 text-xs opacity-70">
              {counts[tab.value]}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
