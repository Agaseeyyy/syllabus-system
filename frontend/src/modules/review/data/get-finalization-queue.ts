import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { buildQuery } from "@/shared/utils/query-string";
import { fetchResult } from "@/shared/lib/fetch-result";
import type { DeanStaffQueueItem, CheckStatusFilter } from "@/shared/types/dean-staff";

export type PrintQueueQuery = {
  page?: number;
  pageSize?: number;
  /** Free-text search over course code/title/faculty name. */
  q?: string;
  /** Exact instructor-name filter (from ?faculty= links). */
  faculty?: string;
  /** Exact program-name filter. */
  program?: string;
  /** Check-status tab: pending (default) | checked | all. */
  status?: CheckStatusFilter;
};

export type GetPrintQueueResult =
  | {
      ok: true;
      data: {
        items: DeanStaffQueueItem[];
        total: number;
        page: number;
        pageSize: number;
        /** Global awaiting-check count for the toolbar badge and sidebar. */
        pendingCheck: number;
        /** Global checked count for the tab badge. */
        checked: number;
        /** Program filter options across all approved syllabi. */
        programs: string[];
      };
    }
  | { ok: false; error: string };

type PrintQueueResponseBody = {
  items?: DeanStaffQueueItem[];
  total?: number;
  page?: number;
  pageSize?: number;
  counts?: { pendingCheck?: number; checked?: number };
  programs?: string[];
};

export const getPrintQueue = cache(
  async (query: PrintQueueQuery = {}): Promise<GetPrintQueueResult> => {
    // Redirects when there is no session.
    await requireUser([ROLES.STAFF]);

    const params = buildQuery({
      page: query.page,
      pageSize: query.pageSize,
      q: query.q?.trim(),
      faculty: query.faculty?.trim(),
      program: query.program?.trim() && query.program !== "all" ? query.program.trim() : undefined,
      status: query.status && query.status !== "pending" ? query.status : undefined,
    });

    const result = await fetchResult<PrintQueueResponseBody>(
      `${API_BASE_URL}/v1/dashboard/dean-staff/queue?${params}`,
      "print queue",
    );
    if (!result.ok) return result;

    const body = result.data;
    return {
      ok: true,
      data: {
        items: body.items ?? [],
        total: body.total ?? 0,
        page: body.page ?? 1,
        pageSize: body.pageSize ?? 5,
        pendingCheck: body.counts?.pendingCheck ?? 0,
        checked: body.counts?.checked ?? 0,
        programs: body.programs ?? [],
      },
    };
  },
);
