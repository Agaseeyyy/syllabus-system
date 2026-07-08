import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";
import { PdfPaneSkeleton } from "./pdf-pane-skeleton";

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


