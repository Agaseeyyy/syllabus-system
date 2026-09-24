import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";

export type AuditFacet = { value: string; count: number };

export type AuditFacets = {
  actions: AuditFacet[];
  entityTypes: AuditFacet[];
  activityActions: AuditFacet[];
};

export type GetAuditFacetsResult = ApiResult<AuditFacets>;

export const getAuditFacets = cache(async (): Promise<GetAuditFacetsResult> => {
  await requireUser([ROLES.ADMIN]);

  const result = await fetchResult<{ data: AuditFacets }>(
    `${API_BASE_URL}/v1/admin/audit-facets`,
    "facets",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.data };
});
