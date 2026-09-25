import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";

/** Backend envelope for admin proxy endpoints: `{ ok, error?, ...payload }`. */
type AdminJsonEnvelope = { ok?: boolean; error?: string } & Record<string, unknown>;

export type AdminJsonResult =
  | { ok: true; json: AdminJsonEnvelope }
  | { ok: false; error: string };

/**
 * Forward the browser cookie to an admin API endpoint and unwrap the
 * `{ ok: true, ... }` envelope both sides share. Callers must run
 * requireUser and their role guard first, like the other admin action
 * helpers; authorization failures propagate instead of being wrapped.
 */
export async function requestAdminJson(
  path: string,
  options: {
    method?: "POST";
    body?: unknown;
    /** Message used when the backend sends no `error` field. */
    fallbackError: (status: number) => string;
  },
): Promise<AdminJsonResult> {
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...(options.method
        ? { method: options.method }
        : { cache: "no-store" as const }),
      headers: {
        ...(options.body !== undefined
          ? { "Content-Type": "application/json" }
          : null),
        Cookie: (await headers()).get("cookie") ?? "",
      },
      ...(options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : null),
    });

    const json: AdminJsonEnvelope = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.error || options.fallbackError(res.status) };
    }

    return { ok: true, json };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
