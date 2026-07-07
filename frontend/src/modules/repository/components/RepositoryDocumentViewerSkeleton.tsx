import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";

export function RepositoryDocumentViewerSkeleton({
  compare = false,
}: {
  compare?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col mx-auto h-[90svh] w-full max-w-6xl rounded-md border overflow-hidden",
        compare && "max-w-11/12",
      )}
    >
      <div className="flex shrink-0 items-center justify-end gap-2 border-b bg-background px-3 py-2">
        {compare ? <Skeleton className="h-8 w-28" /> : null}
        <Skeleton className="h-8 w-20" />
      </div>
      <RepositoryDocumentViewerSkeletonContent compare={compare} />
    </div>
  );
}

export function RepositoryDocumentViewerSkeletonContent({
  compare = false,
}: {
  compare?: boolean;
}) {
  return (
    <div className="h-full bg-muted/40">
      <div
        className={cn(
          compare
            ? "grid h-full grid-cols-1 gap-3 p-3 lg:grid-cols-2"
            : "h-full",
        )}
      >
        <PdfPaneSkeleton compact={compare} />
        {compare ? <PdfPaneSkeleton compact /> : null}
      </div>
    </div>
  );
}

function PdfPaneSkeleton({ compact = false }: { compact?: boolean }) {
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
