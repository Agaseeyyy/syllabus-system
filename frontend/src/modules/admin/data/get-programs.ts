import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";

export type AdminProgram = {
  id: string;
  name: string;
};

type GetProgramsResult =
  | { ok: true; programs: AdminProgram[] }
  | { ok: false; error: string };

export const getPrograms = cache(async (): Promise<GetProgramsResult> => {
  await requireUser([ROLES.ADMIN]);

  const result = await fetchResult<AdminProgram[]>(
    `${API_BASE_URL}/v1/curriculums/programs`,
    "programs",
  );
  if (!result.ok) return result;
  return { ok: true, programs: result.data };
});
