"use server";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import { requestAdminJson } from "@/modules/admin/lib/request-admin-json";
import type { AiBalanceResult } from "@/modules/admin/data/get-ai-config";

export type GetAiBalanceResult =
  | { ok: true; result: AiBalanceResult }
  | { ok: false; error: string };

export async function getAiBalance(): Promise<GetAiBalanceResult> {
  const user = await requireUser([ROLES.ADMIN, ROLES.STAFF]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only admins can view credit balance" };
  }

  const response = await requestAdminJson("/v1/admin/ai-config/balance", {
    fallbackError: (status) => `Failed to fetch balance (${status})`,
  });
  if (!response.ok) {
    return response;
  }

  return {
    ok: true,
    result: (response.json.result ?? response.json.data) as AiBalanceResult,
  };
}
