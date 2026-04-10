"use client";

import { motion } from "motion/react";
import { cardItem } from "@/lib/animations";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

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

// ─── Donut arc helper ─────────────────────────────────────────────────────────

function ComplianceDonut({ percentage }: { percentage: number }) {
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;

  return (
    <div className="relative flex items-center justify-center">
      <svg
        width="180"
        height="180"
        viewBox="0 0 160 160"
        className="-rotate-90"
        aria-hidden
      >
        {/* Track */}
        <circle
          cx="80"
          cy="80"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="14"
          className="text-muted/40"
        />
        {/* Progress */}
        <circle
          cx="80"
          cy="80"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="14"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="text-primary transition-all duration-700 ease-out"
        />
      </svg>
      {/* Center label */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-bold text-foreground leading-none">
          {percentage}%
        </span>
        <span className="text-[10px] font-medium text-muted-foreground tracking-widest mt-1 uppercase">
          Compliant
        </span>
      </div>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ProgramComplianceCard({
  compliancePercentage = 89,
  stats = DEFAULT_STATS,
}: ProgramComplianceCardProps) {
  return (
    <motion.div
      variants={cardItem}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="h-full"
    >
      <Card className="h-full flex flex-col">
        <CardHeader>
          <CardTitle className="text-base font-semibold text-foreground">
            Program Compliance
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Current semester syllabus status overview.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-1 flex-col items-center justify-between gap-6 pb-6">
          {/* Donut chart */}
          <ComplianceDonut percentage={compliancePercentage} />

          {/* Legend */}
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
        </CardContent>
      </Card>
    </motion.div>
  );
}
