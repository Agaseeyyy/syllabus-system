import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { ProgramOption } from "@/modules/courses/types";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";

export type GetProgramsResult = ApiResult<ProgramOption[]>;

export const getPrograms = cache(async (): Promise<GetProgramsResult> => {
  // Redirects when there is no session.
  await requireUser();

  return fetchResult<ProgramOption[]>(`${API_BASE_URL}/v1/curriculums/programs`, "programs");
});
