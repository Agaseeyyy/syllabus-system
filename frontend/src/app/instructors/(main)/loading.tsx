import { Skeleton } from "@/shared/components/ui/skeleton";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

export default function InstructorMainLoading() {
  return (
    <AppPageShell>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-3.5 w-64" />
        </div>
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    </AppPageShell>
  );
}
