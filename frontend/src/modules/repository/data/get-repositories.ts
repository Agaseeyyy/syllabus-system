import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import type {
  PaginatedRepositoryResult,
  Repository,
  RepositoryQueryParams,
} from "@/modules/repository/types/repository";
import { API_BASE_URL } from "@/shared/lib/api";

export type GetRepositoriesResult =
  | { ok: true; data: PaginatedRepositoryResult }
  | { ok: false; error: string };

/**
 * Lists archived syllabi in the repository with optional server-side
 * pagination, search, and facet filters.
 *
 * Cached per query and per session cookie (`"use cache"` scopes cannot read
 * `headers()`, so the cookie is passed in as part of the cache key); writes
 * invalidate it via `updateTag("repository")` in the repository/syllabus
 * server actions.
 */
async function fetchRepositories(
  cookie: string,
  params: RepositoryQueryParams,
): Promise<GetRepositoriesResult> {
  "use cache";
  cacheTag("repository");

  try {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.search?.trim()) query.set("search", params.search.trim());
    if (params.academicYear && params.academicYear !== "All Years") {
      query.set("academicYear", params.academicYear);
    }
    if (params.program && params.program !== "All Programs") {
      query.set("program", params.program);
    }
    if (params.instructor && params.instructor !== "All Instructors") {
      query.set("instructor", params.instructor);
    }
    if (params.sortBy) query.set("sortBy", params.sortBy);
    if (params.courseCode?.trim()) query.set("courseCode", params.courseCode.trim());
    if (params.excludeId) query.set("excludeId", params.excludeId);
    if (params.paginate !== undefined) {
      query.set("paginate", String(params.paginate));
    }

    const queryString = query.toString();
    const url = queryString
      ? `${API_BASE_URL}/v1/repository?${queryString}`
      : `${API_BASE_URL}/v1/repository`;

    const response = await fetch(url, { headers: { cookie } });

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch repository: ${response.statusText}`,
      };
    }

    const raw = await response.json();
    if (Array.isArray(raw)) {
      return {
        ok: true,
        data: {
          items: raw as Repository[],
          total: raw.length,
          page: 1,
          limit: raw.length,
          totalPages: 1,
          hasMore: false,
        },
      };
    }

    const paginated = raw as PaginatedRepositoryResult;
    return {
      ok: true,
      data: {
        items: paginated.items ?? [],
        total: paginated.total ?? 0,
        page: paginated.page ?? 1,
        limit: paginated.limit ?? 12,
        totalPages: paginated.totalPages ?? 1,
        hasMore: paginated.hasMore ?? false,
      },
    };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getRepositories = cache(
  async (params?: RepositoryQueryParams): Promise<GetRepositoriesResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchRepositories(cookie, params ?? {});
  },
);
