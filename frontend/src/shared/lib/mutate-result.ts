import "server-only";

import { authHeaders } from "@/shared/lib/auth-headers";

export type MutationResult<T = Record<string, unknown>> =
  | { ok: true; json: T }
  | { ok: false; error: string };

/**
 * Server-side mutation (POST/PUT/PATCH) that forwards the caller's session
 * cookie and normalises the backend's `{ ok, data | message | error }` envelope
 * into a {@link MutationResult}. Throws-free: a non-2xx response, an `ok: false`
 * payload, or a network error all become `{ ok: false, error }`, preferring the
 * backend's own text and falling back to `Could not <resource> (<status>)`.
 * The caller reads `json` to shape its own success payload.
 */
export async function mutateResult<T = Record<string, unknown>>(
  url: string,
  options: { method: "POST" | "PUT" | "PATCH"; body: unknown; resource: string },
): Promise<MutationResult<T>> {
  try {
    const res = await fetch(url, {
      method: options.method,
      headers: await authHeaders(),
      body: JSON.stringify(options.body),
    });

    const json = (await res.json().catch(() => ({}))) as T & {
      ok?: boolean;
      error?: string;
      message?: string;
    };

    if (!res.ok || !json.ok) {
      return {
        ok: false,
        error:
          json.error ||
          json.message ||
          `Could not ${options.resource} (${res.status}). Try again.`,
      };
    }

    return { ok: true, json };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
