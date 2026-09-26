import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";
import { buildQuery } from "@/shared/utils/query-string";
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

type GetActivityLogsArgs = {
  page?: number;
  pageSize?: number;
  action?: string;
};

type GetActivityLogsResult =
  | { ok: true; logs: ActivityLogEntry[]; pagination: Pagination }
  | { ok: false; error: string };

async function fetchActivityLogs(args: GetActivityLogsArgs): Promise<GetActivityLogsResult> {
  await requireUser([ROLES.ADMIN]);

  const query = buildQuery({ page: args.page, pageSize: args.pageSize, action: args.action });

  const result = await fetchResult<{
    logs: ActivityLogEntry[];
    pagination: Pagination;
  }>(`${API_BASE_URL}/v1/admin/activity-logs?${query}`, "activity logs");

  if (!result.ok) return result;
  return { ok: true, logs: result.data.logs, pagination: result.data.pagination };
}

export const getActivityLogs = cache(fetchActivityLogs);
