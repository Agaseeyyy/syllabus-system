"use server";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

export type TriggerBookSyncInput = {
  sourceTypes?: string[];
  skipEnrichment?: boolean;
  /** Backfill-only run: enrichment phases against stored books, no external fetching. */
  phases?: string[];
  /** Disable Koha's incremental early-stop and walk the entire catalog (~45k items). */
  fullSync?: boolean;
  /** Catalog page (1–500) a manual Koha scan starts on. Defaults to 1. */
  kohaStartPage?: number;
};

export type TriggerBookSyncResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

export async function triggerBookSync(input: TriggerBookSyncInput): Promise<TriggerBookSyncResult> {
  const user = await requireUser([ROLES.ADMIN]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only administrators can trigger book synchronization." };
  }

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/book-sync/trigger`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify(input),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.error || `Could not trigger sync (${res.status}). Try again.` };
    }

    return { ok: true, message: json.message ?? "Sync started" };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
