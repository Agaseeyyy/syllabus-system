import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  image?: string | null;
  chairProgram?: { id: string; name: string } | null;
};

export type GetUsersResult =
  | { ok: true; users: AdminUser[] }
  | { ok: false; error: string };

export const getUsers = cache(async (): Promise<GetUsersResult> => {
  await requireUser();

  try {
    const res = await fetch(`${API_BASE_URL}/v1/users`, {
      headers: { Cookie: (await headers()).get("cookie") ?? "" },
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, error: `Failed to fetch users: ${res.statusText}` };
    }

    const json = (await res.json()) as { users: AdminUser[] };
    return { ok: true, users: json.users };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
});
