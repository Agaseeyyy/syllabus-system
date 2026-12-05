import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";

export type AiUsageMetrics = {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  modelCalls: number;
};

export type AiUsageDay = AiUsageMetrics & { dayKey: string };

export type AiUsageUser = {
  userId: string;
  name: string;
  email: string;
  role: string;
  exempt: boolean;
  today: AiUsageMetrics;
  totals: AiUsageMetrics;
  days: AiUsageDay[];
};

export type AiUsageData = {
  days: number;
  limit: number;
  resetAt: string;
  today: AiUsageMetrics;
  users: AiUsageUser[];
};

export type GetAiUsageResult = ApiResult<AiUsageData>;

/** Recent AI generation/token usage for the admin settings panel. */
export const getAiUsage = cache(async (days = 7): Promise<GetAiUsageResult> => {
  await requireUser([ROLES.ADMIN]);

  const result = await fetchResult<{ data: AiUsageData }>(
    `${API_BASE_URL}/v1/admin/ai-usage?days=${days}`,
    "AI usage",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.data };
});
