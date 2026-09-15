import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type {
  PaginatedRepositoryItemsResult,
  RepositoryQueryParams,
} from "@/modules/repository/types/repository";
import { getRepositories } from "./get-repositories";
import { getRepositoryFacets } from "./get-repository-facets";
import { toRepositoryItem } from "@/modules/repository/utils/repository-items";

export type GetRepositoryItemsResult =
  | {
      ok: true;
      data: {
        pagination: PaginatedRepositoryItemsResult;
        academicYears: string[];
        programs: string[];
        instructors: string[];
      };
    }
  | { ok: false; error: string };

/**
 * Aggregates initial repository page items and server-side facets.
 */
export const getRepositoryItems = cache(
  async (params?: RepositoryQueryParams): Promise<GetRepositoryItemsResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    const [reposRes, facetsRes] = await Promise.all([
      getRepositories(params),
      getRepositoryFacets(),
    ]);

    if (!reposRes.ok) return reposRes;

    const items = reposRes.data.items.map(toRepositoryItem);
    const pagination: PaginatedRepositoryItemsResult = {
      items,
      total: reposRes.data.total,
      page: reposRes.data.page,
      limit: reposRes.data.limit,
      totalPages: reposRes.data.totalPages,
      hasMore: reposRes.data.hasMore,
    };

    const facets = facetsRes.ok
      ? facetsRes.data
      : {
          academicYears: ["All Years"],
          programs: ["All Programs"],
          instructors: ["All Instructors"],
        };

    return {
      ok: true,
      data: {
        pagination,
        academicYears: facets.academicYears,
        programs: facets.programs,
        instructors: facets.instructors,
      },
    };
  },
);
