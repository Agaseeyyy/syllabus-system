"use client";

import { cn } from "@/shared/utils/utils";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

export function PdfPaneSkeleton({
  compact = false,
  wrap = true,
}: {
  compact?: boolean;
  wrap?: boolean;
}) {
  const content = (
    <div
      className={cn(
        "flex w-full flex-col gap-3",
        compact ? "max-w-2xl" : "",
      )}
    >
      <div
        className={cn(
          "mx-auto w-full rounded-sm border border-border/50 bg-background",
          compact ? "h-[70svh] max-w-2xl" : "h-full w-full",
        )}
      >
        <div className="flex flex-col gap-2 p-6">
          <div className="h-4 w-1/2 rounded-sm" />
          <div className="h-3 w-3/4 rounded-sm" />
          <div className="h-3 w-2/3 rounded-sm" />
          <div className="mt-4 h-3 w-full rounded-sm" />
          <div className="h-3 w-5/6 rounded-sm" />
          <div className="h-3 w-11/12 rounded-sm" />
          <div className="h-3 w-3/4 rounded-sm" />
        </div>
      </div>

      {compact && (
        <div className="mx-auto w-full max-w-2xl rounded-sm border border-border/50 bg-background h-[55svh]">
          <div className="flex flex-col gap-2 p-6">
            <div className="h-4 w-1/3 rounded-sm" />
            <div className="h-3 w-2/3 rounded-sm" />
            <div className="mt-4 h-3 w-full rounded-sm" />
            <div className="h-3 w-5/6 rounded-sm" />
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-sm bg-card">
      <div className="flex flex-1 justify-center overflow-hidden bg-muted/60 p-4">
        {wrap ? (
          <PhantomSkeleton style={{ flex: "1 1 auto", minWidth: 0 }}>
            {content}
          </PhantomSkeleton>
        ) : (
          content
        )}
      </div>
    </div>
  );
}
