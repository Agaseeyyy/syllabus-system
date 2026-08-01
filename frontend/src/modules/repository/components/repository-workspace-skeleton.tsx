import { Skeleton } from "@/shared/components/ui/skeleton";
import { RepositoryDocumentViewerSkeletonContent } from "./repository-document-viewer-skeleton";

export function RepositoryWorkspaceSkeleton({
  compare = false,
}: {
  compare?: boolean;
}) {
  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border/70 bg-background px-3 sm:px-4">
        <Skeleton className="h-5 w-5 rounded" />
        <Skeleton className="hidden h-5 w-16 rounded sm:block" />
        <div className="min-w-0">
          <Skeleton className="h-4 w-40 rounded" />
          <Skeleton className="mt-1 h-3 w-28 rounded" />
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          <div className="hidden items-center gap-1 sm:flex">
            <Skeleton className="h-8 w-8 rounded" />
            <Skeleton className="h-4 w-12 rounded" />
            <Skeleton className="h-8 w-8 rounded" />
          </div>

          <Skeleton className="hidden h-5 w-px bg-border sm:block" />

          <div className="hidden items-center gap-1 sm:flex">
            <Skeleton className="h-8 w-8 rounded" />
            <Skeleton className="h-4 w-10 rounded" />
            <Skeleton className="h-8 w-8 rounded" />
          </div>

          <Skeleton className="hidden h-5 w-px bg-border sm:block" />

          <Skeleton className="h-8 w-8 rounded" />
          <Skeleton className="h-8 w-8 rounded" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <RepositoryDocumentViewerSkeletonContent compare={compare} />
      </div>
    </div>
  );
}
