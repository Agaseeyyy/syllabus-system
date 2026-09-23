import "server-only";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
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
  | { ok: true; users: AdminUser[]; total: number; page: number; pageSize: number }
  | { ok: false; error: string };

type UsersResponseBody = {
  users?: AdminUser[];
  total?: number;
  page?: number;
  pageSize?: number;
};

export type UsersQuery = {
  page?: number;
  pageSize?: number;
  query?: string;
  programId?: string | null;
  needsAssignment?: boolean;
  sort?: string;
};

/** Query params for the admin users table, straight from the URL. */
export const usersQueryToParams = (query: UsersQuery): URLSearchParams => {
  const params = new URLSearchParams();
  if (query.page) params.set("page", String(query.page));
  if (query.pageSize) params.set("pageSize", String(query.pageSize));
  if (query.query?.trim()) params.set("q", query.query.trim());
  if (query.programId) params.set("programId", query.programId);
  if (query.needsAssignment) params.set("needs", "true");
  if (query.sort) params.set("sort", query.sort);
  return params;
};

export const getUsers = cache(async (query: UsersQuery = {}): Promise<GetUsersResult> => {
  await requireUser([ROLES.ADMIN]);

  const params = usersQueryToParams(query);

  try {
    const res = await fetch(`${API_BASE_URL}/v1/users?${params.toString()}`, {
      headers: { Cookie: (await headers()).get("cookie") ?? "" },
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, error: `Failed to fetch users: ${res.statusText}` };
    }

    const body = (await res.json()) as UsersResponseBody;
    return {
      ok: true,
      users: body.users ?? [],
      total: body.total ?? body.users?.length ?? 0,
      page: body.page ?? 1,
      pageSize: body.pageSize ?? 10,
    };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
});
