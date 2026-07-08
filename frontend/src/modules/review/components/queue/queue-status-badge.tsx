"use client";

import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/lib/utils";
import type { DeanStaffFinalizationStatus } from "@/shared/lib/dean-staff";

export function QueueStatusBadge({
  status,
}: {
  status: DeanStaffFinalizationStatus;
}) {
  const className =
    status === "Awaiting Format"
      ? "border-chart-3/30 bg-chart-3/10 text-chart-3"
      : "border-primary/30 bg-primary/10 text-primary";

  return (
    <Badge
      variant="outline"
      className={cn(
        "rounded-full px-3 py-1 text-xs font-semibold",
        className,
      )}
    >
      <span className="size-2 rounded-full bg-current/80" />
      {status}
    </Badge>
  );
}