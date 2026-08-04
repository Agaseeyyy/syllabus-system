import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/modules/auth/data/require-user";
import { API_BASE_URL } from "@/shared/config/constants";
import type { DeanStaffQueueItem } from "@/shared/lib/dean-staff";

export type DeanStaffCounts = {
  pendingWatermarking: number;
  readyForRelease: number;
  releasedThisWeek: number;
  inFinalizationQueue: number;
};

export type GetDeanStaffDashboardResult =
  | {
      ok: true;
      data: {
        counts: DeanStaffCounts;
        items: DeanStaffQueueItem[];
      };
    }
  | { ok: false; error: string };

export const getDeanStaffDashboard = cache(
  async (): Promise<GetDeanStaffDashboardResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const cookieHeader = (await headers()).get("cookie") ?? "";
      const baseHeaders: Record<string, string> = { cookie: cookieHeader };

      const res = await fetch(`${API_BASE_URL}/v1/dashboard/dean-staff`, {
        headers: baseHeaders,
        cache: "no-store",
      });

      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch dashboard: ${res.statusText}`,
        };
      }
      const data = (await res.json()) as {
        counts: DeanStaffCounts;
        items: DeanStaffQueueItem[];
      };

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
