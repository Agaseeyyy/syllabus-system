import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";

export type AuditLogEntry = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: unknown;
  ip: string | null;
  createdAt: string;
  actor: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
};

export type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

type GetAuditLogsArgs = {
  page?: number;
  pageSize?: number;
  action?: string;
  entityType?: string;
};

type GetAuditLogsResult =
  | { ok: true; logs: AuditLogEntry[]; pagination: Pagination }
  | { ok: false; error: string };

async function fetchAuditLogs(args: GetAuditLogsArgs): Promise<GetAuditLogsResult> {
  await requireUser([ROLES.ADMIN]);

  const params = new URLSearchParams();
  if (args.page) params.set("page", String(args.page));
  if (args.pageSize) params.set("pageSize", String(args.pageSize));
  if (args.action) params.set("action", args.action);
  if (args.entityType) params.set("entityType", args.entityType);

  const result = await fetchResult<{
    logs: AuditLogEntry[];
    pagination: Pagination;
  }>(`${API_BASE_URL}/v1/admin/audit-logs?${params}`, "audit logs");

  if (!result.ok) return result;
  return { ok: true, logs: result.data.logs, pagination: result.data.pagination };
}

export const getAuditLogs = cache(fetchAuditLogs);
