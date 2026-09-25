"use server";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import { requestAdminJson } from "@/modules/admin/lib/request-admin-json";

export type SyncLogLine = {
  ts: string;
  level: "info" | "warn" | "error";
  text: string;
};

export type GetSyncLogsResult =
  | { ok: true; logs: SyncLogLine[] }
  | { ok: false; error: string };

export async function getSyncLogs(args?: {
  lines?: number;
  q?: string;
  level?: string;
}): Promise<GetSyncLogsResult> {
  const user = await requireUser([ROLES.ADMIN]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only admins can view server logs" };
  }

  const params = new URLSearchParams();
  if (args?.lines) params.set("lines", String(args.lines));
  if (args?.q) params.set("q", args.q);
  if (args?.level) params.set("level", args.level);

  const response = await requestAdminJson(
    `/v1/admin/book-sync/logs?${params}`,
    {
      fallbackError: (status) => `Failed to fetch logs (${status})`,
    },
  );
  if (!response.ok) {
    return response;
  }

  return { ok: true, logs: response.json.logs as SyncLogLine[] };
}
