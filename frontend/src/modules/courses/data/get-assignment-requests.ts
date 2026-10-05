import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { ApiResult } from "@/shared/lib/fetch-result";
import type { AssignmentRequest } from "@/modules/courses/types/assignment-request";

/**
 * `pending` is the queue awaiting the caller's decision; `mine` is the caller's
 * own open requests. The backend partitions each per role (see
 * listAssignmentRequests), so the same scope reads differently for an
 * instructor, a chair and an admin.
 */
export type AssignmentRequestScope = "mine" | "pending";

export type AssignmentRequestsPage = { requests: AssignmentRequest[] };

export type GetAssignmentRequestsResult = ApiResult<AssignmentRequestsPage>;

/**
 * Fetches one scope of assignment requests for the current session. Course and
 * roster writes invalidate it through `updateTag("courses")`, the same tag the
 * course catalog uses, so a join/approve refreshes both the grid and this queue.
 */
async function fetchAssignmentRequests(
  cookie: string,
  scope: AssignmentRequestScope,
): Promise<GetAssignmentRequestsResult> {
  "use cache";
  cacheTag("courses");

  try {
    const url = `${API_BASE_URL}/v1/courses/assignment-requests?scope=${scope}`;
    const response = await fetch(url, { headers: { cookie } });

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch assignment requests: ${response.statusText}`,
      };
    }

    return { ok: true, data: (await response.json()) as AssignmentRequestsPage };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getAssignmentRequests = cache(
  async (
    scope: AssignmentRequestScope,
  ): Promise<GetAssignmentRequestsResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchAssignmentRequests(cookie, scope);
  },
);
