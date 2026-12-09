"use client";

import { Calendar, Clock, Layers } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";

interface SettingsContextRibbonProps {
  isAdmin: boolean;
  isProgramChair?: boolean;
  /** Overrides the role badge, e.g. "Program governance". */
  label?: string;
  academicYear: string;
  semester: string;
  termWeeks: number;
}

export function SettingsContextRibbon({
  isAdmin,
  isProgramChair = false,
  label,
  academicYear,
  semester,
  termWeeks,
}: SettingsContextRibbonProps) {
  const consoleLabel =
    label ??
    (isAdmin
      ? "Admin Governance"
      : isProgramChair
        ? "Program Chair Console"
        : "Dean Staff Console");

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <Badge variant="outline" mono normal>
          {consoleLabel}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <div className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-muted-foreground shadow-xs">
          <Calendar className="size-3.5 text-primary" />
          <span className="font-medium text-foreground">AY {academicYear}</span>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-muted-foreground shadow-xs">
          <Clock className="size-3.5 text-primary" />
          <span className="font-medium text-foreground">{semester}</span>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-muted-foreground shadow-xs">
          <Layers className="size-3.5 text-primary" />
          <span className="font-medium text-foreground">{termWeeks} Weeks</span>
        </div>
      </div>
    </div>
  );
}
