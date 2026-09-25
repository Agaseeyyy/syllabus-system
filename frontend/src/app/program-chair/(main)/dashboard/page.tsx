import type { Metadata } from "next";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import { getReviewQueue } from "@/modules/review/data/get-review-queue";
import { getProgramChairDashboard } from "@/modules/dashboard/data/get-program-chair-dashboard";
import ProgramChairDashboard from "@/modules/dashboard/components/program-chair-dashboard";

export const metadata: Metadata = {
  title: "Dashboard | Program Chair",
  description:
    "Overview of program compliance, faculty submissions, and recent syllabus revisions.",
};

export default async function ProgramChairDashboardPage() {
  // The auth redirect stays at page level so it guards the streamed section
  // children below; `requireUser` is `cache()`d, so the getters' internal
  // calls dedup to this one.
  await requireUser([ROLES.PC]);

  // Independent legs start together instead of serializing queue → dashboard;
  // each card awaits its own promise inside a Suspense boundary.
  const queuePromise = getReviewQueue({ pageSize: 1 }).catch(() => null);
  const dashboardPromise = getProgramChairDashboard().catch(() => null);

  return (
    <ProgramChairDashboard
      queuePromise={queuePromise}
      dashboardPromise={dashboardPromise}
    />
  );
}
