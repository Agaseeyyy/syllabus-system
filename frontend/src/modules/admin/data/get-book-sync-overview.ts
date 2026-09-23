import "server-only";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";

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

export type GetBookSyncOverviewResult =
  | { ok: true; data: BookSyncOverview }
  | { ok: false; error: string };

export const getBookSyncOverview = cache(async (): Promise<GetBookSyncOverviewResult> => {
  await requireUser([ROLES.ADMIN]);

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/book-sync/overview`, {
      headers: { Cookie: (await headers()).get("cookie") ?? "" },
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, error: `Failed to fetch book sync overview: ${res.statusText}` };
    }

    const json = (await res.json()) as { data: BookSyncOverview };
    return { ok: true, data: json.data };
  } catch (err) {
    console.error(err);
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
});
