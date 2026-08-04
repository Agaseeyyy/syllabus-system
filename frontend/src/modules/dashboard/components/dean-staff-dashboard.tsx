import {
  ArrowRight,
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

export default function DeanStaffDashboard({
  counts,
}: {
  counts: DeanStaffCounts;
}) {
  const statusCards = [
    {
      value: counts.pendingCheck,
      label: "Awaiting Check",
      icon: ClipboardCheck,
      note: "In the print queue, needs format & standards review",
    },
    {
      value: counts.checkedThisWeek,
      label: "Checked this Week",
      icon: History,
      note: "Last 7 days",
    },
    {
      value: counts.returnedThisWeek,
      label: "Returned for Revision",
      icon: Undo2,
      note: "Sent back to authors",
    },
    {
      value: counts.inPrintQueue,
      label: "In Print Queue",
      icon: Layers,
      note: "Awaiting check",
    },
  ];

  return (
    <AppPageShell>
      <div className="flex flex-col gap-8">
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
              />
            ))}
          </div>
        </section>

        <section className="flex items-center justify-between gap-4 rounded-xl border border-border/70 bg-card px-4 py-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-base font-medium text-foreground">
              Print Queue
            </h2>
            <p className="text-sm text-muted-foreground">
              {counts.inPrintQueue}{" "}
              {counts.inPrintQueue === 1 ? "syllabus" : "syllabi"} awaiting
              review.
            </p>
          </div>
          <Button asChild variant="outline" className="h-8 shrink-0 gap-2">
            <Link href="/dean-staff/print-queue">
              Open queue
              <ArrowRight className="size-4" />
            </Link>
          </Button>
        </section>
      </div>
    </AppPageShell>
  );
}
