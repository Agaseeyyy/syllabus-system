"use server";

import { revalidateTag, updateTag } from "next/cache";
import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";

export type UpdateSettingsResult =
  | { ok: true; archivedCount: number }
  | { ok: false; error: string };

export async function updateSettings(
  academicYear: string,
  semester: string,
  termWeeks: number,
  syllabusDeadlineAt: string | null,
  archiveOldTerm: boolean = true,
): Promise<UpdateSettingsResult> {
  await requireUser([ROLES.ADMIN, ROLES.STAFF]);
  const yearMatch = academicYear.match(/^(\d{4})-(\d{4})$/);
  if (!yearMatch || parseInt(yearMatch[2], 10) !== parseInt(yearMatch[1], 10) + 1) {
    return {
      ok: false,
      error: "Academic year must be formatted as YYYY-YYYY with consecutive years.",
    };
  }
  try {
    const res = await fetch(`${API_BASE_URL}/v1/settings`, {
      method: "PATCH",
      headers: await authHeaders(),
      body: JSON.stringify({
        academicYear,
        semester,
        termWeeks,
        syllabusDeadlineAt,
        archiveOldTerm,
      }),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      return {
        ok: false,
        error: errorData.message || errorData.error || "Failed to update settings",
      };
    }

    const data = await res.json().catch(() => ({}));

    // Settings are a tagged cache (see get-settings.ts): updateTag gives the
    // actor read-your-own-writes, the "max" profile lets other sessions
    // converge in the background. When archiving is enabled the syllabi land
    // in the repository, whose reads are cached under the repository tag, so
    // that tag is invalidated on the archive path only.
    updateTag("settings");
    revalidateTag("settings", "max");

    if (archiveOldTerm) {
      updateTag("repository");
      revalidateTag("repository", "max");
    }

    return {
      ok: true,
      archivedCount: typeof data.archivedCount === "number" ? data.archivedCount : 0,
    };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}
