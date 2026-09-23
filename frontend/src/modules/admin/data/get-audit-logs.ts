import "server-only";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";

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

export type GetAuditLogsArgs = {
  page?: number;
  pageSize?: number;
  action?: string;
  entityType?: string;
};

export type GetAuditLogsResult =
  | { ok: true; logs: AuditLogEntry[]; pagination: Pagination }
  | { ok: false; error: string };

async function fetchAuditLogs(args: GetAuditLogsArgs): Promise<GetAuditLogsResult> {
  await requireUser([ROLES.ADMIN]);

  const params = new URLSearchParams();
  if (args.page) params.set("page", String(args.page));
  if (args.pageSize) params.set("pageSize", String(args.pageSize));
  if (args.action) params.set("action", args.action);
  if (args.entityType) params.set("entityType", args.entityType);

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/audit-logs?${params}`, {
      headers: { Cookie: (await headers()).get("cookie") ?? "" },
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, error: `Failed to fetch audit logs: ${res.statusText}` };
    }

    const json = (await res.json()) as {
      logs: AuditLogEntry[];
      pagination: Pagination;
    };
    return { ok: true, logs: json.logs, pagination: json.pagination };
  } catch (err) {
    console.error(err);
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

export const getAuditLogs = cache(fetchAuditLogs);
