"use server";

import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";

export type CancelJobResult =
  | { ok: true; cancelled: boolean; reason: string | null }
  | { ok: false; error: string };

/**
 * Ask a running Koha catalog scan to stop at its next page boundary.
 * Cooperative: the backend worker finalizes the job as CANCELLED itself.
 */
export async function cancelBookSyncJob(jobId: string): Promise<CancelJobResult> {
  const user = await requireUser([ROLES.ADMIN]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only administrators can cancel sync jobs." };
  }

  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/admin/book-sync/jobs/${encodeURIComponent(jobId)}/cancel`,
      {
        method: "POST",
        headers: await authHeaders(),
      },
    );

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.message || json.error || `Could not cancel job (${res.status}). Try again.` };
    }

    return { ok: true, cancelled: json.data.cancelled, reason: json.data.reason ?? null };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
