import type { Metadata } from "next";

import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { getPrintQueue } from "@/modules/review/data/get-finalization-queue";
import {
  CHECK_STATUS_TABS,
  type CheckStatusFilter,
} from "@/shared/types/dean-staff";
import { FinalizationQueueNotes } from "@/modules/review/components/queue/finalization-queue-notes";
import { FinalizationQueueTable } from "@/modules/review/components/queue/finalization-queue-table";
import { PrintQueueHeader } from "@/modules/review/components/queue/print-queue-header";
import { buildPrintQueueHref } from "@/modules/review/utils/print-queue-href";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Print Queue | Dean's Staff",
  description:
    "Review PC-approved syllabi for format and standards alignment, then print and mark them checked.",
};

const PRINT_QUEUE_PAGE_SIZE = 5;
const STATUS_FILTERS = CHECK_STATUS_TABS.map((tab) => tab.value);

type PrintQueueSearchParams = {
  faculty?: string;
  q?: string;
  program?: string;
  status?: string;
  page?: string;
};

export default async function DeanStaffPrintQueuePage({
  searchParams,
}: {
  searchParams: Promise<PrintQueueSearchParams>;
}) {
  const { faculty, q, program, status, page } = await searchParams;
  const statusFilter = ((STATUS_FILTERS as readonly string[]).includes(status ?? "")
    ? status
    : "pending") as CheckStatusFilter;
  const trimmedQuery = q?.trim() ?? "";
  const selectedProgramValue = program?.trim() || "all";
  const facultyValue = faculty?.trim() || null;
  const pageIndex = Math.max(1, Number.parseInt(page ?? "1", 10) || 1);

  // Server-driven: the DB filters and paginates; each visit loads one page.
  const result = await getPrintQueue({
    page: pageIndex,
    pageSize: PRINT_QUEUE_PAGE_SIZE,
    q: q?.trim() || undefined,
    faculty: faculty?.trim() || undefined,
    program: program?.trim() || undefined,
    status: statusFilter,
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

  const { items, total, pageSize, pendingCheck, checked, programs } = result.data;

  const hrefContext = {
    query: trimmedQuery,
    selectedProgram: selectedProgramValue,
    facultyFilter: facultyValue,
    statusFilter,
  };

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
          query={trimmedQuery}
          selectedProgram={selectedProgramValue}
          facultyFilter={facultyValue}
          statusFilter={statusFilter}
          header={
            <PrintQueueHeader
              statusFilter={statusFilter}
              pendingCheck={pendingCheck}
              counts={{
                pending: pendingCheck,
                checked: checked,
                all: pendingCheck + checked,
              }}
              buildHref={(overrides) =>
                buildPrintQueueHref(hrefContext, overrides)
              }
            />
          }
        />
        <FinalizationQueueNotes />
      </div>
    </AppPageShell>
  );
}
