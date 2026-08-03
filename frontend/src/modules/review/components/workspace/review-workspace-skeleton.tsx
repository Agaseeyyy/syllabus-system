"use client";

import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { PdfPaneSkeleton } from "@/shared/components/pdf-pane-skeleton";

export function ReviewWorkspaceSkeleton() {
  return (
    <PhantomSkeleton>
      <div className="flex h-svh flex-col overflow-hidden bg-background">
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border/70 bg-background px-3 sm:px-4">
          <div className="size-5 rounded" />
          <div className="size-5 rounded" />
          <div className="hidden h-5 w-16 rounded-full border border-border/60 sm:block" />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-semibold text-foreground">
              Syllabus Review
            </p>
            <p className="text-xs text-muted-foreground">
              Submitted by {""} · v{""}
            </p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <div className="hidden h-8 w-28 rounded-md border border-border/60 sm:block" />
            <div className="hidden h-8 w-20 rounded-md border border-border/60 sm:block" />
            <div className="hidden size-8 rounded-full border border-border/60 sm:block" />
            <div className="h-8 w-24 rounded-md border border-border/60" />
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="hidden w-80 shrink-0 flex-col gap-3 border-r border-border bg-sidebar p-3 md:flex">
            <p className="text-sm font-semibold text-foreground">
              Review Requirements
            </p>
            <div className="flex flex-col gap-2">
              <div className="h-9 rounded-md border border-border/60" />
              <div className="h-9 rounded-md border border-border/60" />
              <div className="h-9 rounded-md border border-border/60" />
            </div>
            <p className="text-sm font-semibold text-foreground">
              Activity Log
            </p>
            <div className="flex flex-col gap-2">
              <div className="h-9 rounded-md border border-border/60" />
              <div className="h-9 rounded-md border border-border/60" />
            </div>
          </div>

          <div className="min-w-0 flex-1 overflow-hidden">
            <PdfPaneSkeleton wrap={false} />
          </div>
        </div>
      </div>
    </PhantomSkeleton>
  );
}
