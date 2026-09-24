import "server-only";

import { authHeaders } from "@/shared/lib/auth-headers";

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/**
 * Server-side GET that forwards the caller's session cookie and normalises the
 * response into an {@link ApiResult}. Throws-free: a non-2xx response or a
 * network error becomes `{ ok: false, error }`, mirroring the shape every data
 * fetcher already returned by hand. `label` only names the resource in the
 * failure message (e.g. "settings", "faculty").
 */
export async function fetchResult<T>(
  url: string,
  label: string,
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      headers: await authHeaders(),
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, error: `Failed to fetch ${label}: ${res.statusText}` };
    }

    return { ok: true, data: (await res.json()) as T };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}
