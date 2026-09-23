import "server-only";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { Pagination } from "./get-audit-logs";

export type ActivityLogEntry = {
  id: string;
  action: string;
  note: string | null;
  createdAt: string;
  actor: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
  syllabus: {
    id: string;
    title: string;
    status: string;
  } | null;
};

export type GetActivityLogsArgs = {
  page?: number;
  pageSize?: number;
  action?: string;
};

export type GetActivityLogsResult =
  | { ok: true; logs: ActivityLogEntry[]; pagination: Pagination }
  | { ok: false; error: string };

async function fetchActivityLogs(args: GetActivityLogsArgs): Promise<GetActivityLogsResult> {
  await requireUser([ROLES.ADMIN]);

  const params = new URLSearchParams();
  if (args.page) params.set("page", String(args.page));
  if (args.pageSize) params.set("pageSize", String(args.pageSize));
  if (args.action) params.set("action", args.action);

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/activity-logs?${params}`, {
      headers: { Cookie: (await headers()).get("cookie") ?? "" },
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, error: `Failed to fetch activity logs: ${res.statusText}` };
    }

    const json = (await res.json()) as {
      logs: ActivityLogEntry[];
      pagination: Pagination;
    };
    return { ok: true, logs: json.logs, pagination: json.pagination };
  } catch (err) {
    console.error(err);
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

export const getActivityLogs = cache(fetchActivityLogs);
