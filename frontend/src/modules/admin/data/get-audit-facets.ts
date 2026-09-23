import "server-only";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";

export type AuditFacet = { value: string; count: number };

export type AuditFacets = {
  actions: AuditFacet[];
  entityTypes: AuditFacet[];
  activityActions: AuditFacet[];
};

export type GetAuditFacetsResult =
  | { ok: true; data: AuditFacets }
  | { ok: false; error: string };

export const getAuditFacets = cache(async (): Promise<GetAuditFacetsResult> => {
  await requireUser([ROLES.ADMIN]);

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/audit-facets`, {
      headers: { Cookie: (await headers()).get("cookie") ?? "" },
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, error: `Failed to fetch facets: ${res.statusText}` };
    }

    const json = (await res.json()) as { data: AuditFacets };
    return { ok: true, data: json.data };
  } catch (err) {
    console.error(err);
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
});
