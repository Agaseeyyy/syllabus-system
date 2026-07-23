import "server-only";

import { cache } from "react";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/config/constants";
import type { AuthSession } from "@/modules/auth/types";

/**
 * Server-side session lookup via the Better Auth REST endpoint.
 * Mirrors the DAL pattern used elsewhere (e.g. get-syllabus-list): a
 * cached fetch against the backend with the request headers forwarded, so
 * the session cookie travels with the call. No client-side auth helper.
 */
export const getSession = cache(async (): Promise<AuthSession | null> => {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/get-session`, {
      headers: await headers(),
      cache: "no-store",
    });

    if (!res.ok) return null;

    const data = (await res.json()) as
      | { user?: AuthSession["user"]; session?: unknown }
      | null;

    if (!data?.user) return null;

    return data as AuthSession;
  } catch {
    return null;
  }
});
