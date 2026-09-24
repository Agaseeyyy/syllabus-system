import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

// Streaming skeleton for the syllabus detail workspace, shared by the
// admin/dean-staff syllabus-view/[id] and instructors/program-chair syllabi-list/[id] routes.
export function SyllabusDetailLoading() {
  return (
    <PhantomSkeleton>
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        <h1 className="text-2xl font-semibold">Syllabus</h1>
        <p className="text-sm text-muted-foreground">
          Course details and review status.
        </p>
        <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
          <div className="min-h-80 min-w-0 flex-1 rounded-lg border border-border/70 bg-card lg:min-h-0" />
          <div className="h-64 w-full shrink-0 rounded-lg border border-border/70 bg-card lg:h-auto lg:w-80" />
        </div>
      </div>
    </PhantomSkeleton>
  );
}
