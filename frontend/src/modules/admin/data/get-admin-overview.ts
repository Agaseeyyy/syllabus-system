import "server-only";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";

export type AuditActor = {
  id?: string;
  name?: string;
  email?: string;
  role?: string;
} | null;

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

export type GetAdminOverviewResult =
  | { ok: true; data: AdminOverview }
  | { ok: false; error: string };

export const getAdminOverview = cache(async (): Promise<GetAdminOverviewResult> => {
  await requireUser([ROLES.ADMIN]);

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/overview`, {
      headers: { Cookie: (await headers()).get("cookie") ?? "" },
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, error: `Failed to fetch overview: ${res.statusText}` };
    }

    const json = (await res.json()) as { ok: boolean; data: AdminOverview };
    return { ok: true, data: json.data };
  } catch (err) {
    console.error(err);
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
});
