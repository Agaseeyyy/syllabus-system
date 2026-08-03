import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

export default function InstructorMainLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-semibold">Overview</h1>
            <p className="text-sm text-muted-foreground">
              Your syllabi and activity at a glance.
            </p>
          </div>
          <div className="h-28 rounded-xl border border-border bg-surface" />
          <div className="h-64 rounded-xl border border-border bg-surface" />
        </div>
      </PhantomSkeleton>
    </AppPageShell>
  );
}
