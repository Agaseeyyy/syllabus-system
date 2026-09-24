import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";
import type { Settings } from "@/modules/settings/types/settings";

export type GetSettingsResult = ApiResult<Settings>;

export const getSettings = cache(
  async (): Promise<GetSettingsResult> => {
    // Redirects when there is no session, so the result is always a user.
    await requireUser();

    return fetchResult<Settings>(`${API_BASE_URL}/v1/settings`, "settings");
  },
);
