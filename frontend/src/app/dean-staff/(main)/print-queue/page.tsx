import type { Metadata } from "next";

import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import { FinalizationQueueNotes } from "@/modules/review/components/queue/finalization-queue-notes";
import { FinalizationQueueTable } from "@/modules/review/components/queue/finalization-queue-table";

export const metadata: Metadata = {
  title: "Print Queue | Dean's Staff",
  description:
    "Review PC-approved syllabi for format and standards alignment, then print and mark them checked.",
};

const PRINT_QUEUE_PAGE_SIZE = 5;

export default async function DeanStaffPrintQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ faculty?: string; q?: string; program?: string; page?: string }>;
}) {
  const { faculty, q, program, page } = await searchParams;
  const pageIndex = Math.max(1, Number.parseInt(page ?? "1", 10) || 1);

  // Server-driven: the DB filters and paginates; each visit loads one page.
  const result = await getPrintQueue({
    page: pageIndex,
    pageSize: PRINT_QUEUE_PAGE_SIZE,
    q: q?.trim() || undefined,
    faculty: faculty?.trim() || undefined,
    program: program?.trim() || undefined,
  });

  if (!result.ok) {
    return (
      <AppPageShell>
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <p className="text-sm font-medium text-destructive">
            Failed to load print queue
          </p>
          <p className="text-xs text-muted-foreground">
            {result.error ?? "An unexpected error occurred. Please try again."}
          </p>
        </div>
      </AppPageShell>
    );
  }

  const { items, total, pageSize, pendingCheck, programs } = result.data;

  return (
    <AppPageShell>
      <div className="flex flex-col gap-6">
        <FinalizationQueueTable
          items={items}
          total={total}
          page={pageIndex}
          pageSize={pageSize}
          pendingCheck={pendingCheck}
          programs={programs}
          query={q?.trim() ?? ""}
          selectedProgram={program?.trim() || "all"}
          facultyFilter={faculty?.trim() || null}
        />
        <FinalizationQueueNotes />
      </div>
    </AppPageShell>
  );
}
