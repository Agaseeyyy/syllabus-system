import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Repository } from "@/modules/repository/types/repository";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";

export type GetRepositoryResult = ApiResult<Repository>;

/**
 * Fetches a single repository entry (with its document buffer) by id. Used by
 * the repository detail header.
 */
export const getRepository = cache(async (id: string): Promise<GetRepositoryResult> => {
  // Redirects when there is no session.
  await requireUser();

  return fetchResult<Repository>(`${API_BASE_URL}/v1/repository/${id}`, "repository");
});
