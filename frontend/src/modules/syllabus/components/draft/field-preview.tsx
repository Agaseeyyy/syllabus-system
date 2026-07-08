"use client";

import { Skeleton } from "@/shared/components/ui/skeleton";

export function FieldPreview() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-10" />
    </div>
  );
}
