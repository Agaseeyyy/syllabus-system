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

export type { ComplianceStat };

interface ProgramComplianceCardProps {
  compliancePercentage?: number;
  stats?: ComplianceStat[];
}

// ─── Default mock data (fallback only — dashboard passes real stats) ──────────

const DEFAULT_STATS: ComplianceStat[] = [
  {
    label: "Approved",
    percentage: 0,
    color: "text-chart-2",
    dotColor: "bg-chart-2",
  },
  {
    label: "Pending",
    percentage: 0,
    color: "text-chart-3",
    dotColor: "bg-chart-3",
  },
  {
    label: "Draft",
    percentage: 0,
    color: "text-muted-foreground",
    dotColor: "bg-muted-foreground",
  },
  {
    label: "Under Revision",
    percentage: 0,
    color: "text-chart-1",
    dotColor: "bg-chart-1",
  },
];

// ─── Component ────────────────────────────────────────────────────────────────

export function ProgramComplianceCard({
  compliancePercentage,
  stats,
}: ProgramComplianceCardProps) {
  const resolvedStats = stats && stats.length > 0 ? stats : DEFAULT_STATS;
  const total = resolvedStats.reduce((sum, s) => sum + s.percentage, 0);

  // Compliance is the share of syllabi that are approved.
  const derivedCompliance =
    compliancePercentage ??
    (total > 0
      ? Math.round(
          (resolvedStats.find((s) => s.label === "Approved")?.percentage ?? 0) /
            total *
            100,
        )
      : 0);

  const usingFallback = !stats || stats.length === 0;

  return (
    <ProgramChairDashboardCard
      title="Program Compliance"
      description="Current semester syllabus status overview."
      contentClassName="flex flex-1 flex-col items-center justify-between gap-6 pb-6"
    >
          <DonutChart percentage={derivedCompliance} />

          <div className="grid grid-cols-2 gap-x-8 gap-y-2 w-full">
            {resolvedStats.map((stat) => (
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

          {usingFallback && process.env.NODE_ENV === "development" && (
            <p className="mt-2 text-center text-xs text-muted-foreground/60">
              Sample Data
            </p>
          )}
    </ProgramChairDashboardCard>
  );
}
