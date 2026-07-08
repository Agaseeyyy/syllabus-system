import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";

export function PdfPaneSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-sm bg-card">
      <div className="flex h-8 shrink-0 items-center justify-between border-b bg-sidebar px-3">
        <div className="flex items-center gap-2">
          <Skeleton className="size-4" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-12" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="size-4" />
          <Skeleton className="size-4" />
          <Skeleton className="size-4" />
        </div>
      </div>

      <div className="flex flex-1 justify-center overflow-hidden bg-muted/60 p-4">
        <div
          className={cn(
            "flex w-full flex-col gap-3",
            compact ? "max-w-2xl" : "max-w-6xl",
          )}
        >
          <Skeleton
            className={cn(
              "mx-auto w-full rounded-sm bg-background",
              compact ? "h-[70svh] max-w-2xl" : "h-full w-full",
            )}
          />

          {compact && (
            <Skeleton
              className={cn(
                "mx-auto w-full rounded-sm bg-background",
                compact ? "h-[55svh] max-w-2xl" : "h-[64svh] max-w-4xl",
              )}
            />
          )}
        </div>
      </div>
    </div>
  );
}