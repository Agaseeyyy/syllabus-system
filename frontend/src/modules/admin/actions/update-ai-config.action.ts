"use server";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import type { AiPublicConfig } from "@/modules/admin/data/get-ai-config";

export type UpdateAiConfigInput = {
  provider?: string;
  model?: string;
  baseUrl?: string;
  apiKey?: string | null;
};

export type UpdateAiConfigResult =
  | { ok: true; data: AiPublicConfig }
  | { ok: false; error: string };

export async function updateAiConfig(input: UpdateAiConfigInput): Promise<UpdateAiConfigResult> {
  const user = await requireUser([ROLES.ADMIN, ROLES.STAFF]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only administrators can change AI configuration." };
  }

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/ai-config`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify(input),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.error || `Could not save AI configuration (${res.status}). Try again.` };
    }

    return { ok: true, data: json.data };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
