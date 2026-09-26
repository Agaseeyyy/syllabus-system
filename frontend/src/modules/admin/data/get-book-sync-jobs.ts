import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";
import { buildQuery } from "@/shared/utils/query-string";
import type { BookSyncJob } from "./get-book-sync-overview";
import type { Pagination } from "./get-audit-logs";

export type SyncJobWithDuration = BookSyncJob & { durationMs: number | null };

type GetBookSyncJobsArgs = {
  page?: number;
  pageSize?: number;
  status?: string;
  sourceType?: string;
};

type GetBookSyncJobsResult =
  | { ok: true; jobs: SyncJobWithDuration[]; pagination: Pagination }
  | { ok: false; error: string };

export const getBookSyncJobs = cache(
  async (args: GetBookSyncJobsArgs): Promise<GetBookSyncJobsResult> => {
    await requireUser([ROLES.ADMIN]);

    const query = buildQuery({
      page: args.page,
      pageSize: args.pageSize,
      status: args.status,
      sourceType: args.sourceType,
    });

    const result = await fetchResult<{
      jobs: SyncJobWithDuration[];
      pagination: Pagination;
    }>(`${API_BASE_URL}/v1/admin/book-sync/jobs?${query}`, "sync jobs");

    if (!result.ok) return result;
    return { ok: true, jobs: result.data.jobs, pagination: result.data.pagination };
  }
);
