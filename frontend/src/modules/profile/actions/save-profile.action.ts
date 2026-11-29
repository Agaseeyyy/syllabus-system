"use server";

import type { MyProfile } from "@/modules/profile/types";
import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";

type Result =
  | { success: true; user: MyProfile }
  | { success: false; error: string };

/** Saves the signatory identity and marks the first-sign-in setup complete. */
export async function saveProfile(input: {
  title: string;
  credentials: string;
}): Promise<Result> {
  await requireUser();

  const title = input.title.trim();
  const credentials = input.credentials
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!title) {
    return { success: false, error: "Position is required." };
  }

  try {
    const response = await fetch(`${API_BASE_URL}/v1/users/me/profile`, {
      method: "PUT",
      headers: await authHeaders(),
      body: JSON.stringify({ title, credentials }),
    });

    if (!response.ok) {
      const text = await response.text();
      return {
        success: false,
        error: `Failed to save profile: ${response.status} ${text}`.trim(),
      };
    }

    const data = (await response.json()) as { user: MyProfile };
    return { success: true, user: data.user };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}
