import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";

export type AiPublicConfig = {
  provider: string;
  model: string;
  baseUrl: string;
  dailyGenerationLimit: number;
  source: {
    provider: "db" | "env";
    model: "db" | "env";
    baseUrl: "db" | "env";
    apiKey: "db" | "env";
    dailyGenerationLimit: "db" | "default";
  };
  apiKeyMasked: string | null;
  hasApiKey: boolean;
  updatedAt: string | null;
};

export type AiBalanceResult =
  | {
      ok: true;
      provider: string;
      balance?: string | null;
      currency?: string;
      isAvailable?: boolean;
      usage?: number | null;
      limit?: number | null;
      remaining?: number | null;
    }
  | { ok: false; provider?: string; unsupported?: boolean; error: string };

export type GetAiConfigResult = ApiResult<AiPublicConfig>;

export const getAiConfig = cache(async (): Promise<GetAiConfigResult> => {
  await requireUser([ROLES.ADMIN, ROLES.STAFF]);

  const result = await fetchResult<{ data: AiPublicConfig }>(
    `${API_BASE_URL}/v1/admin/ai-config`,
    "AI config",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.data };
});
