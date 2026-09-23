import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { Settings } from "@/modules/settings/types/settings";

export type GetSettingsResult =
  | { ok: true; data: Settings }
  | { ok: false; error: string };

export const getSettings = cache(
  async (): Promise<GetSettingsResult> => {
    // Redirects when there is no session, so the result is always a user.
    await requireUser();

    try {
      const res = await fetch(`${API_BASE_URL}/v1/settings`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      });

      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch settings: ${res.statusText}`,
        };
      }

      const data = (await res.json()) as Settings;
      return { ok: true, data };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
