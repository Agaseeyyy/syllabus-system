"use client";

import { useEffect } from "react";
import type { PhantomUiAttributes } from "@aejkatappaja/phantom-ui";

import { Card, CardContent, CardHeader } from "@/shared/components/ui/card";
import { Skeleton } from "@/shared/components/ui/skeleton";

declare module "react/jsx-runtime" {
  namespace JSX {
    interface IntrinsicElements {
      "phantom-ui": PhantomUiAttributes;
    }
  }
}

export function DraftLayoutSkeleton() {
  useEffect(() => {
    import("@aejkatappaja/phantom-ui");
  }, []);

  return (
    <phantom-ui
      loading
      animation="shimmer"
      reveal={0}
      style={{ display: "block", height: "100%" }}
    >
      <DraftLoadingShell />
    </phantom-ui>
  );
}

function DraftLoadingShell() {
  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 items-center justify-between border-b bg-background px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Skeleton className="size-7" />
          <Skeleton className="size-7" />
          <Skeleton className="h-5 w-16 rounded-full" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-14" />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Skeleton className="hidden h-5 w-40 rounded-full lg:block" />
          <Skeleton className="h-8 w-16" />
          <Skeleton className="h-8 w-20" />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden bg-muted/40">
        <aside className="hidden h-full w-68 shrink-0 flex-col border-r bg-sidebar md:flex">
          <div className="border-b px-4 py-3">
            <Skeleton className="h-3 w-28" />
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
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-6 w-56" />
                </div>
                <Skeleton className="h-4 w-32" />
              </div>
              <Skeleton className="h-1 w-full rounded-full" />
            </div>
          </section>

          <section className="min-h-0 flex-1 overflow-hidden px-4 py-6 lg:px-8">
            <Card className="mx-auto w-full max-w-5xl">
              <CardHeader>
                <Skeleton className="h-6 w-44" />
                <Skeleton className="h-4 w-80" />
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <FieldPreview />
                  <FieldPreview />
                </div>
                <Skeleton className="h-9 w-full" />
              </CardContent>
            </Card>
          </section>

          <footer className="border-t bg-background px-4 py-3">
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
              <Skeleton className="h-9 w-24" />
              <div className="flex items-center gap-2">
                <Skeleton className="h-9 w-20" />
                <Skeleton className="h-9 w-24" />
              </div>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}

function SidebarGroupPreview({ title, rows }: { title: string; rows: number }) {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-3 w-24" aria-label={title} />
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-8 w-full" />
      ))}
    </div>
  );
}

function FieldPreview() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-10" />
    </div>
  );
}
