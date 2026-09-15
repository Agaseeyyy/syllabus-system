import type { Metadata } from "next";

import { getReviewQueue } from "@/modules/review/data/get-review-queue";
import ProgramChairDashboard from "@/modules/dashboard/components/program-chair-dashboard";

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
