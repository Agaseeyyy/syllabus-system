import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { InstructorOption } from "@/modules/courses/types/curriculum";
import { API_BASE_URL } from "@/shared/lib/api";

export type GetInstructorsResult =
  | { ok: true; users: InstructorOption[] }
  | { ok: false; error: string };

export const getInstructors = cache(
  async (): Promise<GetInstructorsResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      // `assignable` asks for the people a placement may name as its teacher.
      // An empty role instead asked for every account, which handed the picker
      // the staff rosters of unrelated programs, and the fixed role list left
      // out the administrators who teach a class part-time.
      const res = await fetch(`${API_BASE_URL}/v1/users?assignable=1`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      });

      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch instructors: ${res.statusText}`,
        };
      }

      const json = (await res.json()) as { users: InstructorOption[] };
      return { ok: true, users: json.users };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
