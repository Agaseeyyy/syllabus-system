"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import { getAuditLogs, type AuditLogEntry } from "@/modules/admin/data/get-audit-logs";
import {
  getActivityLogs,
  type ActivityLogEntry,
} from "@/modules/admin/data/get-activity-logs";
import type { Pagination } from "@/modules/admin/data/get-audit-logs";

export type FetchAuditPageResult =
  | {
      ok: true;
      logs: AuditLogEntry[];
      activityLogs: ActivityLogEntry[];
      pagination: Pagination;
      activityPagination: Pagination;
    }
  | { ok: false; error: string };

export async function fetchAuditPage(args: {
  page?: number;
  pageSize?: number;
  action?: string;
  entityType?: string;
  activityAction?: string;
}): Promise<FetchAuditPageResult> {
  await requireUser([ROLES.ADMIN]);

  const [audit, activity] = await Promise.all([
    getAuditLogs({ page: args.page, pageSize: args.pageSize, action: args.action, entityType: args.entityType }),
    getActivityLogs({ page: args.page, pageSize: args.pageSize, action: args.activityAction }),
  ]);

  if (!audit.ok) return { ok: false, error: audit.error };
  if (!activity.ok) return { ok: false, error: activity.error };

  return {
    ok: true,
    logs: audit.logs,
    activityLogs: activity.logs,
    pagination: audit.pagination,
    activityPagination: activity.pagination,
  };
}
