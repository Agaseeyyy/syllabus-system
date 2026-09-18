import {
  CHECK_STATUS_TABS,
  type CheckStatusFilter,
} from "@/shared/types/dean-staff";

export const PRINT_QUEUE_BASE_PATH = "/dean-staff/print-queue";

/**
 * Merges the current print-queue filters with overrides and returns the
 * target URL. Shared by the server header (tabs) and the client table
 * (toolbar/pagination) so every link carries the same filter state.
 * Filter changes drop `page` to reset to the first page.
 */
export function buildPrintQueueHref(
  current: {
    query: string;
    selectedProgram: string;
    facultyFilter?: string | null;
    statusFilter?: CheckStatusFilter;
  },
  overrides: Record<string, string | undefined> = {},
): string {
  const merged: Record<string, string | undefined> = {
    q: current.query || undefined,
    program:
      current.selectedProgram && current.selectedProgram !== "all"
        ? current.selectedProgram
        : undefined,
    faculty: current.facultyFilter ?? undefined,
    status:
      current.statusFilter && current.statusFilter !== "pending"
        ? current.statusFilter
        : undefined,
    ...overrides,
  };

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `${PRINT_QUEUE_BASE_PATH}?${qs}` : PRINT_QUEUE_BASE_PATH;
}

export { CHECK_STATUS_TABS };
