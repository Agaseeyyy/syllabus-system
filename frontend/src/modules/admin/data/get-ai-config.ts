import "server-only";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";

export type AiPublicConfig = {
  provider: string;
  model: string;
  baseUrl: string;
  source: {
    provider: "db" | "env";
    model: "db" | "env";
    baseUrl: "db" | "env";
    apiKey: "db" | "env";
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

export type GetAiConfigResult =
  | { ok: true; data: AiPublicConfig }
  | { ok: false; error: string };

export const getAiConfig = cache(async (): Promise<GetAiConfigResult> => {
  await requireUser([ROLES.ADMIN, ROLES.STAFF]);

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/ai-config`, {
      headers: { Cookie: (await headers()).get("cookie") ?? "" },
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, error: `Failed to fetch AI config: ${res.statusText}` };
    }

    const json = (await res.json()) as { data: AiPublicConfig };
    return { ok: true, data: json.data };
  } catch (err) {
    console.error(err);
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
});
