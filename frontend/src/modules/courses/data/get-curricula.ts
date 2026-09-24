import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";
import type { CurriculumOption } from "@/modules/courses/types/curriculum";

export type GetCurriculaResult = ApiResult<CurriculumOption[]>;

/**
 * Fetches all available curricula.
 */
export const getCurricula = cache(async (): Promise<GetCurriculaResult> => {
  // Redirects when there is no session.
  await requireUser();

  return fetchResult<CurriculumOption[]>(`${API_BASE_URL}/v1/curriculums`, "curricula");
});
