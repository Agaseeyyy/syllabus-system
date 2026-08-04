import { cn } from "@/shared/utils/utils";
import { PdfPaneSkeleton } from "@/shared/components/pdf-pane-skeleton";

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
      <RepositoryDocumentViewerSkeletonContent compare={compare} />
    </div>
  );
}

export function RepositoryDocumentViewerSkeletonContent({
  compare = false,
  wrap = true,
}: {
  compare?: boolean;
  wrap?: boolean;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-muted/40">
      <div
        className={cn(
          compare
            ? "grid min-h-0 flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-2"
            : "flex min-h-0 flex-1 flex-col",
        )}
      >
        <PdfPaneSkeleton compact={compare} wrap={wrap} />
        {compare ? <PdfPaneSkeleton compact wrap={wrap} /> : null}
      </div>
    </div>
  );
}
