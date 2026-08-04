"use client";

import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { RepositoryDocumentViewerSkeletonContent } from "@/shared/components/document-viewer/repository-document-viewer-skeleton";

export function RepositoryWorkspaceSkeleton({
  compare = false,
}: {
  compare?: boolean;
}) {
  return (
    <PhantomSkeleton>
      <div className="flex h-svh flex-col overflow-hidden bg-background">
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border/70 bg-background px-3 sm:px-4">
          <div className="size-5 rounded" />
          <div className="hidden size-5 rounded sm:block" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">
              Repository Record
            </p>
            <p className="text-xs text-muted-foreground">No academic year · 0</p>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <div className="hidden items-center gap-1 sm:flex">
              <div className="size-8 rounded-md border border-border/60" />
              <div className="h-4 w-12 rounded-sm" />
              <div className="size-8 rounded-md border border-border/60" />
            </div>

            <div className="hidden h-5 w-px bg-border sm:block" />

            <div className="hidden items-center gap-1 sm:flex">
              <div className="size-8 rounded-md border border-border/60" />
              <div className="h-4 w-10 rounded-sm" />
              <div className="size-8 rounded-md border border-border/60" />
            </div>

            <div className="h-5 w-px bg-border hidden sm:block" />

            <div className="size-8 rounded-md border border-border/60" />
            <div className="size-8 rounded-md border border-border/60" />
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          <RepositoryDocumentViewerSkeletonContent compare={compare} wrap={false} />
        </div>
      </div>
    </PhantomSkeleton>
  );
}
