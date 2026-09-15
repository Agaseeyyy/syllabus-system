"use server";

import { getRepositories } from "@/modules/repository/data/get-repositories";
import type {
  PaginatedRepositoryItemsResult,
  RepositoryQueryParams,
} from "@/modules/repository/types/repository";
import { toRepositoryItem } from "@/modules/repository/utils/repository-items";

export type FetchRepositoryItemsActionResult =
  | { ok: true; data: PaginatedRepositoryItemsResult }
  | { ok: false; error: string };

export async function fetchRepositoryItemsAction(
  params?: RepositoryQueryParams,
): Promise<FetchRepositoryItemsActionResult> {
  const result = await getRepositories(params);
  if (!result.ok) {
    return result;
  }

  const items = result.data.items.map(toRepositoryItem);

  return {
    ok: true,
    data: {
      items,
      total: result.data.total,
      page: result.data.page,
      limit: result.data.limit,
      totalPages: result.data.totalPages,
      hasMore: result.data.hasMore,
    },
  };
}
