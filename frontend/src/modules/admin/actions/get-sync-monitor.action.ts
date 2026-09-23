"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import { getBookSyncOverview, type BookSyncOverview } from "@/modules/admin/data/get-book-sync-overview";
import {
  getBookSyncJobs,
  type SyncJobWithDuration,
} from "@/modules/admin/data/get-book-sync-jobs";
import type { Pagination } from "@/modules/admin/data/get-audit-logs";

export type SyncMonitorSnapshot = {
  overview: BookSyncOverview;
  jobs: SyncJobWithDuration[];
  pagination: Pagination;
};

export type GetSyncMonitorResult =
  | { ok: true; snapshot: SyncMonitorSnapshot }
  | { ok: false; error: string };

/**
 * Polling-friendly snapshot for live sync monitoring. Not cached so each
 * call returns fresh job state.
 */
export async function getSyncMonitor(
  page = 1,
  pageSize = 10
): Promise<GetSyncMonitorResult> {
  await requireUser([ROLES.ADMIN]);

  const [overview, jobs] = await Promise.all([
    getBookSyncOverview(),
    getBookSyncJobs({ page, pageSize }),
  ]);

  if (!overview.ok) return { ok: false, error: overview.error };
  if (!jobs.ok) return { ok: false, error: jobs.error };

  return {
    ok: true,
    snapshot: {
      overview: overview.data,
      jobs: jobs.jobs,
      pagination: jobs.pagination,
    },
  };
}
