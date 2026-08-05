import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/config/constants";
import type { DeanStaffQueueItem } from "@/shared/types/dean-staff";

export type GetPrintQueueResult =
  | { ok: true; data: DeanStaffQueueItem[] }
  | { ok: false; error: string };

export const getPrintQueue = cache(
  async (): Promise<GetPrintQueueResult> => {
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
          error: `Failed to fetch print queue: ${res.statusText}`,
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
