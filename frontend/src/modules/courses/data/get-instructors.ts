import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { InstructorOption } from "@/modules/courses/types/program-plan";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";

export type GetInstructorsResult =
  | { ok: true; users: InstructorOption[] }
  | { ok: false; error: string };

export const getInstructors = cache(async (): Promise<GetInstructorsResult> => {
  // Redirects when there is no session.
  await requireUser();

  // `assignable` asks for the people a placement may name as its teacher.
  // An empty role instead asked for every account, which handed the picker
  // the staff rosters of unrelated programs, and the fixed role list left
  // out the administrators who teach a class part-time.
  const result = await fetchResult<{ users: InstructorOption[] }>(
    `${API_BASE_URL}/v1/users?assignable=1`,
    "instructors",
  );
  if (!result.ok) return result;
  return { ok: true, users: result.data.users };
});
