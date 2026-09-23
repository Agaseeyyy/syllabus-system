"use server";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import type { AiBalanceResult } from "@/modules/admin/data/get-ai-config";

export type GetAiBalanceResult =
  | { ok: true; result: AiBalanceResult }
  | { ok: false; error: string };

export async function getAiBalance(): Promise<GetAiBalanceResult> {
  const user = await requireUser([ROLES.ADMIN, ROLES.STAFF]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only admins can view credit balance" };
  }

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/ai-config/balance`, {
      headers: {
        Cookie: (await headers()).get("cookie") ?? "",
      },
      cache: "no-store",
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.error || `Failed to fetch balance (${res.status})` };
    }

    return { ok: true, result: (json.result ?? json.data) as AiBalanceResult };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
