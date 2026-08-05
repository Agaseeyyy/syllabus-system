import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  History,
  Layers,
  Undo2,
} from "lucide-react";
import Link from "next/link";

import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { DashboardMetricCard } from "@/shared/components/data-display/dashboard-metric-card";
import { Button } from "@/shared/components/ui/button";

import type { DeanStaffCounts } from "@/modules/dashboard/data/get-dean-staff-dashboard";
import type { DeanStaffQueueItem } from "@/shared/types/dean-staff";

export default function DeanStaffDashboard({
  counts,
  items,
}: {
  counts: DeanStaffCounts;
  items?: DeanStaffQueueItem[];
}) {
  const statusCards = [
    {
      value: counts.pendingCheck,
      label: "Awaiting Check",
      icon: ClipboardCheck,
      note: "Needs format & standards review",
      iconBg: "bg-chart-1/10",
    },
    {
      value: counts.checkedThisWeek,
      label: "Checked this Week",
      icon: History,
      note: "Last 7 days",
      iconBg: "bg-chart-2/10",
    },
    {
      value: counts.returnedThisWeek,
      label: "Returned for Revision",
      icon: Undo2,
      note: "Sent back to authors",
      iconBg: "bg-chart-3/10",
    },
    {
      value: counts.inPrintQueue,
      label: "In Print Queue",
      icon: Layers,
      note: "Awaiting check",
      iconBg: "bg-chart-4/10",
    },
  ];

  const pendingItems = items?.filter((i) => i.checkStatus === "Awaiting Check") ?? [];

  return (
    <AppPageShell>
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-semibold text-foreground">
              Print Queue Status
            </h2>
            <p className="text-sm text-muted-foreground">
              Monitor syllabi through format and standards review.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {statusCards.map((card) => (
              <DashboardMetricCard
                key={card.label}
                value={card.value}
                label={card.label}
                icon={card.icon}
                note={card.note}
                iconWrapperClassName={card.iconBg}
              />
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-4 rounded-xl border border-border/70 bg-card px-5 py-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="text-base font-semibold text-foreground">
                Print Queue
              </h2>
              <p className="text-sm text-muted-foreground">
                {counts.inPrintQueue}{" "}
                {counts.inPrintQueue === 1 ? "syllabus" : "syllabi"} awaiting
                format &amp; standards review.
              </p>
            </div>
            <Button asChild variant="outline" className="h-8 shrink-0 gap-2">
              <Link href="/dean-staff/print-queue">
                Open queue
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>

          <div className="flex flex-col gap-2 border-t border-border/60 pt-4 sm:flex-row sm:gap-0">
            {[
              { label: "Pending", value: counts.pendingCheck },
              { label: "Checked this week", value: counts.checkedThisWeek },
              { label: "Returned", value: counts.returnedThisWeek },
            ].map((detail) => (
              <div
                key={detail.label}
                className="flex items-center gap-2 px-3 first:pl-0 sm:border-r sm:border-border/60 last:border-r-0"
              >
                <span className="text-xl font-bold tabular-nums text-foreground">
                  {detail.value}
                </span>
                <span className="text-xs text-muted-foreground">
                  {detail.label}
                </span>
              </div>
            ))}
          </div>

          {pendingItems.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-border/60 pt-4">
              {pendingItems.slice(0, 3).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 rounded-lg border border-border/50 bg-muted/30 px-3 py-2.5"
                >
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/60">
                    <BookOpen className="size-4 text-muted-foreground" />
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="truncate text-sm font-medium text-foreground">
                      {item.courseCode} — {item.courseTitle}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {item.facultyName}
                    </p>
                  </div>
                </div>
              ))}
              {pendingItems.length > 3 && (
                <Link
                  href="/dean-staff/print-queue"
                  className="mt-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  + {pendingItems.length - 3} more
                </Link>
              )}
            </div>
          )}
        </section>
      </div>
    </AppPageShell>
  );
}
