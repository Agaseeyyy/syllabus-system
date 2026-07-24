import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/modules/auth/data/require-user";
import { API_BASE_URL } from "@/shared/config/constants";

export type Settings = {
  id: string;
  academicYear: string;
  semester: string;
  updatedAt: string;
};

export type GetSettingsResult =
  | { ok: true; data: Settings }
  | { ok: false; error: string };

export const getSettings = cache(
  async (): Promise<GetSettingsResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const res = await fetch(`${API_BASE_URL}/v1/settings`, {
        headers: await headers(),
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
