import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/config/constants";
import type { DeanStaffQueueItem } from "@/shared/types/dean-staff";

export type DeanStaffCounts = {
  pendingCheck: number;
  checkedThisWeek: number;
  returnedThisWeek: number;
  inPrintQueue: number;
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
