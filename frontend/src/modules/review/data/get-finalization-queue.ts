import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/modules/auth/data/require-user";
import { API_BASE_URL } from "@/shared/config/constants";
import type { DeanStaffQueueItem } from "@/shared/lib/dean-staff";

export type GetFinalizationQueueResult =
  | { ok: true; data: DeanStaffQueueItem[] }
  | { ok: false; error: string };

export const getFinalizationQueue = cache(
  async (): Promise<GetFinalizationQueueResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const cookieHeader = (await headers()).get("cookie") ?? "";
      const res = await fetch(`${API_BASE_URL}/v1/dashboard/dean-staff`, {
        headers: { cookie: cookieHeader },
        cache: "no-store",
      });

      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch finalization queue: ${res.statusText}`,
        };
      }

      const body = (await res.json()) as { items?: DeanStaffQueueItem[] };
      return { ok: true, data: body.items ?? [] };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
