import "server-only";

import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";
import type { RpaSyncStatus } from "@/modules/courses/types/rpa-sync";

/** Status for the Courses-page card. Never cached: it changes after a run. */
export function getRpaSyncStatus() {
  return fetchResult<RpaSyncStatus>(`${API_BASE_URL}/v1/sias/status`, "SIAS sync status");
}
