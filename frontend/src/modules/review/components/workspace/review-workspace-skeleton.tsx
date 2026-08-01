import { Skeleton } from "@/shared/components/ui/skeleton";
import { PdfPaneSkeleton } from "@/modules/repository/components/pdf-pane-skeleton";

export function ReviewWorkspaceSkeleton() {
  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border/70 bg-background px-3 sm:px-4">
        <Skeleton className="size-5 shrink-0 rounded" />
        <Skeleton className="size-5 shrink-0 rounded" />
        <Skeleton className="hidden h-5 w-16 rounded-full sm:block" />
        <div className="min-w-0 space-y-1">
          <Skeleton className="h-4 w-40 rounded" />
          <Skeleton className="h-3 w-32 rounded" />
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Skeleton className="hidden h-8 w-28 rounded sm:block" />
          <Skeleton className="hidden h-8 w-20 rounded sm:block" />
          <Skeleton className="hidden size-8 rounded-full sm:block" />
          <Skeleton className="h-8 w-24 rounded" />
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="hidden w-80 shrink-0 flex-col gap-3 border-r border-border bg-sidebar p-3 md:flex">
          <Skeleton className="h-4 w-32 rounded" />
          <div className="space-y-2">
            <Skeleton className="h-9 w-full rounded-md" />
            <Skeleton className="h-9 w-full rounded-md" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
          <Skeleton className="h-4 w-40 rounded" />
          <div className="space-y-2">
            <Skeleton className="h-9 w-full rounded-md" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
        </div>

        <div className="min-w-0 flex-1 overflow-hidden">
          <PdfPaneSkeleton />
        </div>
      </div>
    </div>
  );
}
