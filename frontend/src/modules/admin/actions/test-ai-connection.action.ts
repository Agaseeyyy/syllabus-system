"use server";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

export type TestConnectionResult = {
  ok: boolean;
  latencyMs: number;
  sample?: string;
  model?: string;
  error?: string;
};

export type TestAiConnectionResult =
  | { ok: true; result: TestConnectionResult }
  | { ok: false; error: string };

export type TestAiConfigCandidate = {
  provider?: string;
  model?: string;
  baseUrl?: string;
  apiKey?: string;
};

export async function testAiConnection(
  candidate?: TestAiConfigCandidate
): Promise<TestAiConnectionResult> {
  const user = await requireUser([ROLES.ADMIN, ROLES.STAFF]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only administrators can test the AI connection." };
  }

  try {
    const res = await fetch(`${API_BASE_URL}/v1/admin/ai-config/test`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify(candidate ?? {}),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.error || `Test request failed (${res.status}). Try again.` };
    }

    return { ok: true, result: json.result };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
