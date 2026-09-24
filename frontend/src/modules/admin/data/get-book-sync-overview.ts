import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";

export type BookSyncJob = {
  id: string;
  sourceType: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  recordsFetched: number;
  recordsCreated: number;
  recordsUpdated: number;
  recordsFailed: number;
  errorMessage: string | null;
};

export type SyncSchedule = {
  enabled: boolean;
  cron: string | null;
  cronExpression: string;
  timezone: string;
  kohaSweepPage: number;
  source: "db" | "env";
  updatedAt: string | null;
  description: string;
  sources: string[];
};

export type BookSyncOverview = {
  stats: {
    totalBooks: number;
    totalChunks: number;
    totalAuthors: number;
    embeddingCoveragePct: number;
    booksWithEmbedding: number;
    manualRunInFlight: boolean;
    manualRunPhase: string | null;
  };
  runningJob: BookSyncJob | null;
  lastCompletedJob: BookSyncJob | null;
  recentJobs: BookSyncJob[];
  schedule: SyncSchedule;
};

export type GetBookSyncOverviewResult = ApiResult<BookSyncOverview>;

export const getBookSyncOverview = cache(async (): Promise<GetBookSyncOverviewResult> => {
  await requireUser([ROLES.ADMIN]);

  const result = await fetchResult<{ data: BookSyncOverview }>(
    `${API_BASE_URL}/v1/admin/book-sync/overview`,
    "book sync overview",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.data };
});
