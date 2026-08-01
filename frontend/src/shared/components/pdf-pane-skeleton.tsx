import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";

export function PdfPaneSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-sm bg-card">
      <div className="flex flex-1 justify-center overflow-hidden bg-muted/60 p-4">
        <div
          className={cn(
            "flex w-full flex-col gap-3",
            compact ? "max-w-2xl" : "",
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