import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";
import type { DeanStaffQueueItem } from "@/shared/types/dean-staff";

export type DeanStaffCounts = {
  pendingCheck: number;
  checkedThisWeek: number;
  returnedThisWeek: number;
  inPrintQueue: number;
};

export type GetDeanStaffDashboardResult = ApiResult<{
  counts: DeanStaffCounts;
  items: DeanStaffQueueItem[];
}>;

export const getDeanStaffDashboard = cache(async (): Promise<GetDeanStaffDashboardResult> => {
  // Redirects when there is no session or the role is wrong.
  await requireUser([ROLES.STAFF]);

  return fetchResult<{ counts: DeanStaffCounts; items: DeanStaffQueueItem[] }>(
    `${API_BASE_URL}/v1/dashboard/dean-staff`,
    "dashboard",
  );
});
