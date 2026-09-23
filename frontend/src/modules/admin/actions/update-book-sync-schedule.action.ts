"use server";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import type { SyncSchedule } from "@/modules/admin/data/get-book-sync-overview";

export type UpdateScheduleInput = {
  enabled?: boolean;
  cronExpression?: string;
  timezone?: string;
  kohaSweepPage?: number;
};

export type UpdateScheduleResult =
  | { ok: true; data: SyncSchedule }
  | { ok: false; error: string };

export async function updateBookSyncSchedule(input: UpdateScheduleInput): Promise<UpdateScheduleResult> {
  const user = await requireUser([ROLES.ADMIN]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only administrators can change the synchronization schedule." };
  }

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/book-sync/schedule`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify(input),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.message || json.error || `Could not update schedule (${res.status}). Try again.` };
    }

    return { ok: true, data: json.data };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
