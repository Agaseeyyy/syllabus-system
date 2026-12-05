"use server";

import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import { mutateResult } from "@/shared/lib/mutate-result";
import type { AiPublicConfig } from "@/modules/admin/data/get-ai-config";

export type UpdateAiConfigInput = {
  provider?: string;
  model?: string;
  baseUrl?: string;
  apiKey?: string | null;
  dailyGenerationLimit?: number;
};

export type UpdateAiConfigResult =
  | { ok: true; data: AiPublicConfig }
  | { ok: false; error: string };

export async function updateAiConfig(input: UpdateAiConfigInput): Promise<UpdateAiConfigResult> {
  const user = await requireUser([ROLES.ADMIN, ROLES.STAFF]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only administrators can change AI configuration." };
  }

  const result = await mutateResult<{ data: AiPublicConfig }>(
    `${API_BASE_URL}/v1/admin/ai-config`,
    { method: "PATCH", body: input, resource: "save AI configuration" },
  );
  if (!result.ok) return result;
  return { ok: true, data: result.json.data };
}
