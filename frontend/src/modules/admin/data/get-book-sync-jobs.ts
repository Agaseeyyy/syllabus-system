import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";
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

    const params = new URLSearchParams();
    if (args.page) params.set("page", String(args.page));
    if (args.pageSize) params.set("pageSize", String(args.pageSize));
    if (args.status) params.set("status", args.status);
    if (args.sourceType) params.set("sourceType", args.sourceType);

    const result = await fetchResult<{
      jobs: SyncJobWithDuration[];
      pagination: Pagination;
    }>(`${API_BASE_URL}/v1/admin/book-sync/jobs?${params}`, "sync jobs");

    if (!result.ok) return result;
    return { ok: true, jobs: result.data.jobs, pagination: result.data.pagination };
  }
);
