"use client";

import { Badge } from "@/shared/components/ui/badge";
import type { DeanStaffCheckStatus } from "@/shared/types/dean-staff";

export function QueueStatusBadge({
  status,
}: {
  status: DeanStaffCheckStatus;
}) {
  const tint = status === "Awaiting Check" ? "chart-3" : "chart-2";

  return (
    <Badge variant="outline" tint={tint} size="pill" semibold>
      <span className="size-2 rounded-full bg-current/80" />
      {status}
    </Badge>
  );
}
