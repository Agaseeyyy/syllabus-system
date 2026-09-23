"use server";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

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

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/book-sync/logs?${params}`, {
      headers: { Cookie: (await headers()).get("cookie") ?? "" },
      cache: "no-store",
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.error || `Failed to fetch logs (${res.status})` };
    }

    return { ok: true, logs: json.logs };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
