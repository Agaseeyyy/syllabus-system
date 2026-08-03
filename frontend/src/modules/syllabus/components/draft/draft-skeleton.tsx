"use client";

import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { FieldPreview } from "./field-preview";
import { SidebarGroupPreview } from "./sidebar-group-preview";

export function DraftLayoutSkeleton() {
  return (
    <PhantomSkeleton>
      <DraftLoadingShell />
    </PhantomSkeleton>
  );
}

function DraftLoadingShell() {
  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 items-center justify-between border-b bg-background px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <div className="size-7 rounded-md border border-border/60" />
          <div className="size-7 rounded-md border border-border/60" />
          <div className="h-5 w-16 rounded-full border border-border/60" />
          <div className="flex items-center gap-2">
            <p className="text-base font-semibold text-foreground">
              Course Title
            </p>
            <span className="text-sm text-muted-foreground">/ Drafting</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden h-5 w-40 rounded-full border border-border/60 lg:block" />
          <div className="h-8 w-8 rounded-md border border-border/60" />
          <div className="h-8 w-8 rounded-md border border-border/60" />
          <div className="h-8 w-8 rounded-md bg-primary/10" />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden bg-muted/40">
        <aside className="hidden h-full w-68 shrink-0 flex-col border-r bg-sidebar md:flex">
          <div className="border-b px-4 py-3">
            <p className="text-sm font-medium text-foreground">
              Syllabus Structure
            </p>
          </div>
          <nav className="flex flex-1 flex-col gap-4 px-4 py-4">
            <SidebarGroupPreview title="Editable Fields" rows={7} />
            <SidebarGroupPreview title="Resources" rows={4} />
          </nav>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <section className="border-b bg-background px-4 py-3">
            <div className="mx-auto flex max-w-5xl flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium text-foreground">
                    Section 1 of 4
                  </p>
                  <p className="text-lg font-semibold text-foreground">
                    Course Information
                  </p>
                </div>
                <div className="h-4 w-32 rounded-sm" />
              </div>
              <div className="h-1 w-full rounded-full bg-muted" />
            </div>
          </section>

          <section className="min-h-0 flex-1 overflow-hidden px-4 py-6 lg:px-8">
            <div className="mx-auto w-full max-w-5xl rounded-lg border border-border/60 bg-card p-6">
              <div className="flex flex-col gap-2">
                <p className="text-lg font-semibold text-foreground">
                  Course Details
                </p>
                <p className="text-sm text-muted-foreground">
                  Provide the basic information about this course.
                </p>
              </div>
              <div className="mt-5 flex flex-col gap-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <FieldPreview />
                  <FieldPreview />
                </div>
                <div className="h-9 rounded-md border border-border/60" />
              </div>
            </div>
          </section>

          <footer className="border-t bg-background px-4 py-3">
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
              <div className="h-9 w-24 rounded-md border border-border/60" />
              <div className="flex items-center gap-2">
                <div className="h-9 w-20 rounded-md border border-border/60" />
                <div className="h-9 w-24 rounded-md bg-primary/10" />
              </div>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
