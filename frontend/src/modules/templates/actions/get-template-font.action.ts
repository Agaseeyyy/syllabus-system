"use server";

import { headers } from "next/headers";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

export type GetTemplateFontResult =
  | { success: true; fontFamily: string | null }
  | { success: false; error?: string };

export async function getTemplateFontAction(
  templateId: string,
): Promise<GetTemplateFontResult> {
  await requireUser();
  if (!templateId) {
    return { success: false, error: "Template ID is required" };
  }

  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/templates/${templateId}/font`,
      {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      },
    );

    if (!response.ok) {
      return { success: false, error: "Failed to fetch font" };
    }

    const data = await response.json();
    return { success: true, fontFamily: data.fontFamily ?? null };
  } catch (err) {
    console.error("Error fetching template font:", err);
    return { success: false, error: "Network error" };
  }
}
