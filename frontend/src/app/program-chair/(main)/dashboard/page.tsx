import type { Metadata } from "next";

import { getReviewQueue } from "@/modules/review/data/get-review-queue";
import ProgramChairDashboard from "@/modules/dashboard/components/program-chair-dashboard";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Dashboard | Program Chair",
  description:
    "Overview of program compliance, faculty submissions, and recent syllabus revisions.",
};

export default async function ProgramChairDashboardPage() {
  const queue = await getReviewQueue({ pageSize: 1 }).catch(() => null);
  return (
    <ProgramChairDashboard
      queueStats={queue?.ok ? queue.data.stats : null}
    />
  );
}
