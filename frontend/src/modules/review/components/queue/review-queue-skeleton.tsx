"use client";

import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

export function ReviewQueueSkeleton() {
  return (
    <PhantomSkeleton>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 @md/main:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-border bg-surface"
            />
          ))}
        </div>
        <div className="h-80 rounded-xl border border-border bg-surface" />
      </div>
    </PhantomSkeleton>
  );
}
