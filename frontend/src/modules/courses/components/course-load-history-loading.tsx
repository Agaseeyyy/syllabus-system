import { Skeleton } from "@/shared/components/ui/skeleton";

export function CourseLoadHistoryLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-40" />
      <div className="flex flex-col gap-3 sm:flex-row">
        <Skeleton className="h-8 flex-1" />
        <Skeleton className="h-8 w-full sm:w-56" />
        <Skeleton className="h-8 w-full sm:w-64" />
      </div>
      <Skeleton className="h-80 w-full" />
    </div>
  );
}
