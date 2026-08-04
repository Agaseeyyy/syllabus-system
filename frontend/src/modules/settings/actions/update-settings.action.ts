"use server";

import { headers } from "next/headers";
import { API_BASE_URL } from "@/shared/lib/config/constants";
import { requireUser } from "@/shared/lib/auth/require-user";

export type UpdateSettingsResult =
  | { ok: true }
  | { ok: false; error: string };

export async function updateSettingsAction(
  academicYear: string,
): Promise<UpdateSettingsResult> {
  await requireUser();
  try {
    const res = await fetch(`${API_BASE_URL}/v1/settings`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify({ academicYear }),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      return {
        ok: false,
        error: errorData.message || errorData.error || "Failed to update settings",
      };
    }

    return { ok: true };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}
