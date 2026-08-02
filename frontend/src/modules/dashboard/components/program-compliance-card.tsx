"use client";

import { cn } from "@/shared/lib/utils";
import { ProgramChairDashboardCard } from "./program-chair-dashboard-card";
import { DonutChart } from "@/shared/components/data-display/donut-chart";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ComplianceStat {
  label: string;
  percentage: number;
  color: string;
  dotColor: string;
}

interface ProgramComplianceCardProps {
  compliancePercentage?: number;
  stats?: ComplianceStat[];
}

// ─── Default mock data (replace with real data when connected) ────────────────

const DEFAULT_STATS: ComplianceStat[] = [
  {
    label: "Approved",
    percentage: 65,
    color: "text-chart-2",
    dotColor: "bg-chart-2",
  },
  {
    label: "Pending",
    percentage: 20,
    color: "text-chart-3",
    dotColor: "bg-chart-3",
  },
  {
    label: "Drafting",
    percentage: 10,
    color: "text-chart-1",
    dotColor: "bg-chart-1",
  },
  {
    label: "Missing",
    percentage: 5,
    color: "text-destructive",
    dotColor: "bg-destructive",
  },
];

// ─── Component ────────────────────────────────────────────────────────────────

export function ProgramComplianceCard({
  compliancePercentage,
  stats = DEFAULT_STATS,
}: ProgramComplianceCardProps) {
  // Compliance is derived from the breakdown: everything that is not "Missing".
  const derivedCompliance =
    compliancePercentage ??
    (100 - (stats.find((s) => s.label === "Missing")?.percentage ?? 0));

  return (
    <ProgramChairDashboardCard
      title="Program Compliance"
      description="Current semester syllabus status overview."
      contentClassName="flex flex-1 flex-col items-center justify-between gap-6 pb-6"
    >
          <DonutChart percentage={derivedCompliance} />

          <div className="grid grid-cols-2 gap-x-8 gap-y-2 w-full">
            {stats.map((stat) => (
              <div key={stat.label} className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={cn("size-2 rounded-full shrink-0", stat.dotColor)}
                  />
                  <span className="text-xs text-muted-foreground truncate">
                    {stat.label}
                  </span>
                </div>
                <span className={cn("text-xs font-semibold shrink-0", stat.color)}>
                  {stat.percentage}%
                </span>
              </div>
            ))}
          </div>

          <p className="mt-2 text-center text-xs text-muted-foreground/60">
            Sample Data
          </p>
    </ProgramChairDashboardCard>
  );
}
