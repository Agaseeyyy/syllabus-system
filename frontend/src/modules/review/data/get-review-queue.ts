import "server-only";

import { cache } from "react";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import {
  mapToQueueItem,
  REVIEW_STATUSES,
  type RawSyllabus,
} from "@/modules/review/lib/review-queue-mapper";
import type { GetReviewQueueResult, ReviewQueueStatsData } from "@/modules/review/types/queue";

export const getReviewQueue = cache(async (): Promise<GetReviewQueueResult> => {
  const user = await requireUser();
  if (!user) return { ok: false, error: "Unauthorized" };

  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus`, {
      headers: { Cookie: (await headers()).get("cookie") ?? "" },
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        ok: false,
        error: `Failed to load review queue: ${res.statusText}`,
      };
    }

    const syllabi = (await res.json()) as RawSyllabus[];

    const items = syllabi
      .filter((s) => REVIEW_STATUSES.has(s.status))
      .map(mapToQueueItem);

    const stats: ReviewQueueStatsData = {
      pendingCount: syllabi.filter((s) => s.status === "PENDING").length,
      underRevisionCount: syllabi.filter((s) => s.status === "REVISION").length,
      approvedYtdCount: syllabi.filter((s) => s.status === "APPROVED").length,
      draftCount: syllabi.filter((s) => s.status === "DRAFT").length,
    };

    return { ok: true, data: { items, stats } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
});
