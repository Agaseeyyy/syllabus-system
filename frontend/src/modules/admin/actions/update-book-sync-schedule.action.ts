"use server";

import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import { mutateResult } from "@/shared/lib/mutate-result";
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

  const result = await mutateResult<{ data: SyncSchedule }>(
    `${API_BASE_URL}/v1/admin/book-sync/schedule`,
    { method: "PUT", body: input, resource: "update schedule" },
  );
  if (!result.ok) return result;
  return { ok: true, data: result.json.data };
}
