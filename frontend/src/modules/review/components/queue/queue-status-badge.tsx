"use client";

import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/utils/utils";
import type { DeanStaffCheckStatus } from "@/shared/types/dean-staff";

export function QueueStatusBadge({
  status,
}: {
  status: DeanStaffCheckStatus;
}) {
  const className =
    status === "Awaiting Check"
      ? "border-chart-3/30 bg-chart-3/10 text-chart-3"
      : "border-chart-2/30 bg-chart-2/10 text-chart-2";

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