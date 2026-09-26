import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";
import { buildQuery } from "@/shared/utils/query-string";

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

  const query = buildQuery({
    page: args.page,
    pageSize: args.pageSize,
    action: args.action,
    entityType: args.entityType,
  });

  const result = await fetchResult<{
    logs: AuditLogEntry[];
    pagination: Pagination;
  }>(`${API_BASE_URL}/v1/admin/audit-logs?${query}`, "audit logs");

  if (!result.ok) return result;
  return { ok: true, logs: result.data.logs, pagination: result.data.pagination };
}

export const getAuditLogs = cache(fetchAuditLogs);
