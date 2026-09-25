"use server";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import { requestAdminJson } from "@/modules/admin/lib/request-admin-json";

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

  const response = await requestAdminJson("/v1/admin/ai-config/test", {
    method: "POST",
    body: candidate ?? {},
    fallbackError: (status) => `Test request failed (${status}). Try again.`,
  });
  if (!response.ok) {
    return response;
  }

  return { ok: true, result: response.json.result as TestConnectionResult };
}
