import "server-only";

import { cache } from "react";
import { ROLES } from "@/shared/constants/roles";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import {
  mapToQueueItem,
  type RawQueueItem,
} from "@/modules/review/lib/review-queue-mapper";
import type {
  GetReviewQueueResult,
  ReviewQueueQuery,
  ReviewQueueScope,
  ReviewQueueStatsData,
} from "@/modules/review/types/queue";

type QueueResponseBody = {
  items?: RawQueueItem[];
  total?: number;
  page?: number;
  pageSize?: number;
  counts?: { pending?: number; revision?: number; approved?: number; draft?: number };
  scope?: { type?: string; unscoped?: boolean; programNames?: string[] };
};

export const getReviewQueue = cache(
  async (query: ReviewQueueQuery = {}): Promise<GetReviewQueueResult> => {
    const user = await requireUser([ROLES.PC]);
    if (!user) return { ok: false, error: "Unauthorized" };

    const params = new URLSearchParams();
    if (query.status) params.set("status", query.status);
    if (query.page) params.set("page", String(query.page));
    if (query.pageSize) params.set("pageSize", String(query.pageSize));
    if (query.q?.trim()) params.set("q", query.q.trim());
    if (query.faculty?.trim()) params.set("faculty", query.faculty.trim());
    if (query.program?.trim()) params.set("program", query.program.trim());
    if (query.sort) params.set("sort", query.sort);

    try {
      const res = await fetch(
        `${API_BASE_URL}/v1/syllabus/queue?${params.toString()}`,
        {
          headers: { Cookie: (await headers()).get("cookie") ?? "" },
          cache: "no-store",
        },
      );

      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to load review queue: ${res.statusText}`,
        };
      }

      const body = (await res.json()) as QueueResponseBody;
      const counts = body.counts ?? {};

      // Callers that only need stats (sidebar badges, dashboard cards) pass
      // pageSize: 1; the items array is then a single throwaway row.
      const stats: ReviewQueueStatsData = {
        pendingCount: counts.pending ?? 0,
        underRevisionCount: counts.revision ?? 0,
        approvedYtdCount: counts.approved ?? 0,
        draftCount: counts.draft ?? 0,
      };

      return {
        ok: true,
        data: {
          items: (body.items ?? []).map(mapToQueueItem),
          total: body.total ?? 0,
          page: body.page ?? 1,
          pageSize: body.pageSize ?? 10,
          stats,
          scope: body.scope
            ? {
                type: body.scope.type ?? "",
                unscoped: body.scope.unscoped ?? false,
                programNames: body.scope.programNames ?? [],
              }
            : undefined,
        },
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);

/** Next syllabus awaiting review for the workspace "Next" button; null when
 * the queue has no other pending item (or the lookup fails). */
export const getReviewQueueNext = cache(
  async (id: string): Promise<string | null> => {
    const user = await requireUser([ROLES.PC]);
    if (!user) return null;

    try {
      const res = await fetch(
        `${API_BASE_URL}/v1/syllabus/queue?nextOf=${encodeURIComponent(id)}`,
        {
          headers: { Cookie: (await headers()).get("cookie") ?? "" },
          cache: "no-store",
        },
      );
      if (!res.ok) return null;

      const body = (await res.json()) as { nextId?: string | null };
      return body.nextId ?? null;
    } catch (err) {
      console.error(err);
      return null;
    }
  },
);
