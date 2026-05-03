import { Skeleton } from "@/components/ui/skeleton";

// ─── DraftHeader Skeleton ─────────────────────────────────────────────────────

export function DraftHeaderSkeleton() {
  return (
    <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-background shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <Skeleton className="size-7 rounded-md shrink-0" />
        <Skeleton className="size-7 rounded-md shrink-0" />
        <Skeleton className="h-5 w-16 rounded-full shrink-0" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-4 w-32 rounded" />
          <Skeleton className="h-3 w-3 rounded" />
          <Skeleton className="h-4 w-14 rounded" />
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Skeleton className="h-5 w-28 rounded-full hidden sm:block" />
        <Skeleton className="h-8 w-16 rounded-md" />
        <Skeleton className="h-8 w-20 rounded-md" />
      </div>
    </div>
  );
}

// ─── SyllabusStructureSidebar Skeleton ────────────────────────────────────────

export function SyllabusStructureSidebarSkeleton() {
  return (
    <div
      className="hidden h-full shrink-0 border-r border-border bg-sidebar md:flex flex-col"
      style={{ width: "17rem" }}
    >
      <div className="border-b border-sidebar-border px-4 py-3">
        <Skeleton className="h-3 w-28 rounded" />
      </div>
      <div className="flex flex-col gap-4 px-4 py-4 flex-1">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3 w-20 rounded mb-1" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-full rounded-md" />
        </div>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3 w-24 rounded mb-1" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-full rounded-md" />
        </div>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3 w-16 rounded mb-1" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-full rounded-md" />
        </div>
      </div>
    </div>
  );
}

// ─── BlockCanvas Skeleton ─────────────────────────────────────────────────────

export function BlockCanvasSkeleton() {
  return (
    <div className="flex-1 overflow-hidden flex flex-col">
      <div className="flex-1 overflow-y-auto px-8 py-8 flex flex-col gap-8 max-w-3xl mx-auto w-full">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-40 rounded" />
          <Skeleton className="h-4 w-full rounded" />
          <Skeleton className="h-4 w-5/6 rounded" />
          <Skeleton className="h-4 w-3/4 rounded" />
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-32 rounded" />
          <Skeleton className="h-4 w-full rounded" />
          <Skeleton className="h-4 w-full rounded" />
          <Skeleton className="h-4 w-4/5 rounded" />
          <Skeleton className="h-4 w-2/3 rounded" />
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-44 rounded" />
          <div className="flex flex-col gap-2 pl-4">
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-11/12 rounded" />
            <Skeleton className="h-4 w-10/12 rounded" />
            <Skeleton className="h-4 w-full rounded" />
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-28 rounded" />
          <Skeleton className="h-4 w-full rounded" />
          <Skeleton className="h-4 w-3/5 rounded" />
        </div>
      </div>
    </div>
  );
}

// ─── AICopilotPanel Skeleton ──────────────────────────────────────────────────

export function AICopilotPanelSkeleton() {
  return (
    <div
      className="hidden h-full shrink-0 border-l border-border bg-sidebar lg:flex flex-col"
      style={{ width: "18rem" }}
    >
      <div className="border-b border-border p-4 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Skeleton className="size-4 rounded" />
          <Skeleton className="h-4 w-20 rounded" />
        </div>
        <Skeleton className="h-3 w-44 rounded" />
      </div>
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-lg border border-border bg-card p-4 flex flex-col gap-3"
          >
            <div className="flex justify-end">
              <Skeleton className="h-4 w-16 rounded-full" />
            </div>
            <Skeleton className="h-3 w-24 rounded" />
            <Skeleton className="h-3 w-full rounded" />
            <Skeleton className="h-3 w-full rounded" />
            <Skeleton className="h-3 w-4/5 rounded" />
            <div className="flex gap-2 pt-1">
              <Skeleton className="h-8 flex-1 rounded-md" />
              <Skeleton className="h-8 w-14 rounded-md" />
            </div>
          </div>
        ))}
        <div className="flex justify-center pt-1">
          <Skeleton className="h-8 w-36 rounded-md" />
        </div>
      </div>
      <div className="border-t border-border p-3 flex items-center gap-2">
        <Skeleton className="h-9 flex-1 rounded-md" />
        <Skeleton className="size-9 rounded-md shrink-0" />
      </div>
    </div>
  );
}

// ─── Full Draft Layout Skeleton ───────────────────────────────────────────────

export function DraftLayoutSkeleton() {
  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <DraftHeaderSkeleton />
      <div className="flex min-h-0 flex-1 overflow-hidden bg-muted/40">
        <SyllabusStructureSidebarSkeleton />
        <BlockCanvasSkeleton />
        <AICopilotPanelSkeleton />
      </div>
    </div>
  );
}
