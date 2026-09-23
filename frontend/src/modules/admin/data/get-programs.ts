import "server-only";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";

export type AdminProgram = {
  id: string;
  name: string;
};

export type GetProgramsResult =
  | { ok: true; programs: AdminProgram[] }
  | { ok: false; error: string };

export const getPrograms = cache(async (): Promise<GetProgramsResult> => {
  await requireUser([ROLES.ADMIN]);

  try {
    const res = await fetch(`${API_BASE_URL}/v1/curriculums/programs`, {
      headers: { Cookie: (await headers()).get("cookie") ?? "" },
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        ok: false,
        error: `Failed to fetch programs: ${res.statusText}`,
      };
    }

    const json = (await res.json()) as AdminProgram[];
    return { ok: true, programs: json };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
});
