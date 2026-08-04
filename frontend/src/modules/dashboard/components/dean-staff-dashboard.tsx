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
      icon: Droplets,
      note: "Awaiting final document control",
    },
    {
      value: counts.readyForRelease,
      label: "Ready for Release",
      icon: CheckCheck,
      note: "Cleared for release",
    },
    {
      value: counts.releasedThisWeek,
      label: "Released this Week",
      icon: History,
      note: "Last 7 days",
    },
    {
      value: counts.inFinalizationQueue,
      label: "In Finalization Queue",
      icon: ClipboardCheck,
      note: "Awaiting watermark",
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
                icon={card.icon}
                note={card.note}
              />
            ))}
          </div>
        </section>

        <DeanStaffQueueTable items={items} />
      </div>
    </AppPageShell>
  );
}
