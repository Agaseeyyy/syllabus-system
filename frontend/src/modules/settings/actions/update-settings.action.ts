"use server";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

export type UpdateSettingsResult =
  | { ok: true; archivedCount: number }
  | { ok: false; error: string };

export async function updateSettings(
  academicYear: string,
  semester: string,
  termWeeks: number,
  archiveOldTerm: boolean = true,
): Promise<UpdateSettingsResult> {
  await requireUser([ROLES.ADMIN, ROLES.STAFF]);
  try {
    const res = await fetch(`${API_BASE_URL}/v1/settings`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify({ academicYear, semester, termWeeks, archiveOldTerm }),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      return {
        ok: false,
        error: errorData.message || errorData.error || "Failed to update settings",
      };
    }

    const data = await res.json().catch(() => ({}));
    return {
      ok: true,
      archivedCount: typeof data.archivedCount === "number" ? data.archivedCount : 0,
    };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}
