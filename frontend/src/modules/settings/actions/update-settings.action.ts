"use server";

import { headers } from "next/headers";
import { API_BASE_URL } from "@/shared/config/constants";

export type UpdateSettingsResult =
  | { ok: true }
  | { ok: false; error: string };

export async function updateSettingsAction(
  academicYear: string,
  semester: string,
): Promise<UpdateSettingsResult> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/settings`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify({ academicYear, semester }),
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
