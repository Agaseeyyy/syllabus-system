import "server-only";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { BookSyncJob } from "./get-book-sync-overview";
import type { Pagination } from "./get-audit-logs";

export type SyncJobWithDuration = BookSyncJob & { durationMs: number | null };

export type GetBookSyncJobsArgs = {
  page?: number;
  pageSize?: number;
  status?: string;
  sourceType?: string;
};

export type GetBookSyncJobsResult =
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

    try {
      const res = await fetch(`${API_BASE_URL}/v1/admin/book-sync/jobs?${params}`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      });

      if (!res.ok) {
        return { ok: false, error: `Failed to fetch sync jobs: ${res.statusText}` };
      }

      const json = (await res.json()) as {
        jobs: SyncJobWithDuration[];
        pagination: Pagination;
      };
      return { ok: true, jobs: json.jobs, pagination: json.pagination };
    } catch (err) {
      console.error(err);
      return { ok: false, error: err instanceof Error ? err.message : "Network error" };
    }
  }
);
