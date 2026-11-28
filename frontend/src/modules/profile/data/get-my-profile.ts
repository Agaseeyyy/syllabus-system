import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";

export type MyProfile = {
  id: string;
  name: string;
  email: string;
  role: string;
  title: string | null;
  credentials: string | null;
  profileCompletedAt: string | null;
};

/**
 * The signed-in user's signatory identity. Deliberately uncached across
 * requests: the onboarding gate must see a profile saved moments ago, even
 * while the encrypted session cookie cache still carries the old value.
 */
export const getMyProfile = cache(
  async (): Promise<ApiResult<MyProfile>> => {
    await requireUser();
    const result = await fetchResult<{ user: MyProfile }>(
      `${API_BASE_URL}/v1/users/me`,
      "profile",
    );
    return result.ok ? { ok: true, data: result.data.user } : result;
  },
);
