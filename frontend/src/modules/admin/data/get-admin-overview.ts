import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";

export type RecentAuditEntry = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  actor: { name?: string; email?: string } | null;
};

export type AdminOverview = {
  stats: {
    totalUsers: number;
    usersByRole: Record<string, number>;
    totalSyllabi: number;
    syllabiByStatus: Record<string, number>;
    totalBooks: number;
    activeTemplates: number;
    runningSyncJobs: number;
  };
  llm: {
    provider: string;
    model: string | null;
    isCustom: boolean;
    updatedAt: string | null;
  };
  bookSync: {
    lastJob: {
      id: string;
      sourceType: string;
      status: string;
      startedAt: string;
      finishedAt: string | null;
    } | null;
  };
  recentAudit: RecentAuditEntry[];
};

export type GetAdminOverviewResult = ApiResult<AdminOverview>;

export const getAdminOverview = cache(async (): Promise<GetAdminOverviewResult> => {
  await requireUser([ROLES.ADMIN]);

  const result = await fetchResult<{ data: AdminOverview }>(
    `${API_BASE_URL}/v1/admin/overview`,
    "overview",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.data };
});
