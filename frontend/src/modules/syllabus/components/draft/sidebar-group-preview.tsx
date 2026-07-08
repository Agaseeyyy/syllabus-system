"use client";

import { Skeleton } from "@/shared/components/ui/skeleton";

export function SidebarGroupPreview({
  title,
  rows,
}: {
  title: string;
  rows: number;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-3 w-24" aria-label={title} />
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-8 w-full" />
      ))}
    </div>
  );
}
