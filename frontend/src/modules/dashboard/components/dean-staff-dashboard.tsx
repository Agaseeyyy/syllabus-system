import {
  CheckCheck,
  ClipboardCheck,
  Droplets,
  History,
} from "lucide-react";

import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { DashboardMetricCard } from "@/shared/components/data-display/dashboard-metric-card";

import { DeanStaffQueueTable } from "@/modules/dashboard/components/dean-staff-queue-table";
import type { DeanStaffCounts } from "@/modules/dashboard/data/get-dean-staff-dashboard";
import type { DeanStaffQueueItem } from "@/shared/lib/dean-staff";

export default function DeanStaffDashboard({
  counts,
  items,
}: {
  counts: DeanStaffCounts;
  items: DeanStaffQueueItem[];
}) {
  const statusCards = [
    {
      value: counts.pendingWatermarking,
      label: "Pending Watermarking",
      status: "Pending",
      icon: Droplets,
      progressValue: 64,
      note: "",
      iconWrapperClassName: "bg-chart-3/14",
      iconClassName: "text-chart-3",
      statusClassName: "border-chart-3/30 bg-chart-3/10 text-chart-3",
      progressClassName: "[&_[data-slot=progress-indicator]]:bg-chart-3",
    },
    {
      value: counts.readyForRelease,
      label: "Ready for Release",
      status: "Ready",
      icon: CheckCheck,
      progressValue: 92,
      note: "",
      iconWrapperClassName: "bg-chart-2/14",
      iconClassName: "text-chart-2",
      statusClassName: "border-chart-2/30 bg-chart-2/10 text-chart-2",
      progressClassName: "[&_[data-slot=progress-indicator]]:bg-chart-2",
    },
    {
      value: counts.releasedThisWeek,
      label: "Released this Week",
      icon: History,
      note: "Last 7 days",
      iconWrapperClassName: "bg-primary/14",
      iconClassName: "text-primary",
      noteClassName: "text-primary",
    },
    {
      value: counts.inFinalizationQueue,
      label: "In Finalization Queue",
      icon: ClipboardCheck,
      note: "Awaiting watermark",
      iconWrapperClassName: "bg-primary/14",
      iconClassName: "text-primary",
      noteClassName: "text-primary",
    },
  ];

  return (
    <AppPageShell>
      <div className="flex flex-col gap-8">
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-semibold text-foreground">
              Document Control Status
            </h2>
            <p className="text-sm text-muted-foreground">
              Monitor watermarking, release readiness, and pending finalization items.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {statusCards.map((card) => (
              <DashboardMetricCard
                key={card.label}
                value={card.value}
                label={card.label}
                status={card.status}
                icon={card.icon}
                progressValue={card.progressValue}
                note={card.note}
                iconWrapperClassName={card.iconWrapperClassName}
                iconClassName={card.iconClassName}
                statusClassName={card.statusClassName}
                progressClassName={card.progressClassName}
                noteClassName={card.noteClassName}
              />
            ))}
          </div>
        </section>

        <DeanStaffQueueTable items={items} />
      </div>
    </AppPageShell>
  );
}
