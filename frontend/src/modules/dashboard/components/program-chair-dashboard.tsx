import { Suspense } from "react";

import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { SubmissionDeadlineNotice } from "@/modules/settings/components/submission-deadline-notice";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";

import { CourseRepositoryCard } from "@/modules/dashboard/components/course-repository-card";
import { FacultySubmissionCard } from "@/modules/dashboard/components/faculty-submission-card";
import { ProgramChairDashboardAnimatedLayout } from "@/modules/dashboard/components/program-chair-dashboard-animated-layout";
import { ProgramComplianceCard } from "@/modules/dashboard/components/program-compliance-card";
import type { ComplianceStat } from "@/modules/dashboard/components/program-compliance-card";
import { RecentRevisionsTable } from "@/modules/dashboard/components/recent-revisions-table";
import type { GetProgramChairDashboardResult } from "@/modules/dashboard/data/get-program-chair-dashboard";

function buildComplianceStats(stats: {
  pendingCount: number;
  underRevisionCount: number;
  approvedYtdCount: number;
  draftCount: number;
}): ComplianceStat[] {
  const total = Math.max(
    1,
    stats.pendingCount +
      stats.underRevisionCount +
      stats.approvedYtdCount +
      stats.draftCount,
  );
  const pct = (n: number) => Math.round((n / total) * 100);
  return [
    {
      label: "Approved",
      percentage: pct(stats.approvedYtdCount),
      color: "text-chart-2",
      dotColor: "bg-chart-2",
    },
    {
      label: "Pending",
      percentage: pct(stats.pendingCount),
      color: "text-chart-3",
      dotColor: "bg-chart-3",
    },
    {
      label: "Draft",
      percentage: pct(stats.draftCount),
      color: "text-muted-foreground",
      dotColor: "bg-muted-foreground",
    },
    {
      label: "Under Revision",
      percentage: pct(stats.underRevisionCount),
      color: "text-chart-1",
      dotColor: "bg-chart-1",
    },
  ];
}

// ─── Streamed sections (server children) ─────────────────────────────────────

// Structurally shaped to the review-queue result the page fetches, so the
// dashboard module keeps no dependency on the review module's internals.
type QueuePromise = Promise<
  | {
      ok: true;
      data: {
        stats: {
          pendingCount: number;
          underRevisionCount: number;
          approvedYtdCount: number;
          draftCount: number;
        };
      };
    }
  | { ok: false }
  | null
>;
type DashboardPromise = Promise<GetProgramChairDashboardResult | null>;

async function ProgramComplianceSection({
  queuePromise,
}: {
  queuePromise: QueuePromise;
}) {
  const queue = await queuePromise;
  return (
    <ProgramComplianceCard
      stats={queue?.ok ? buildComplianceStats(queue.data.stats) : undefined}
    />
  );
}

async function FacultySubmissionSection({
  dashboardPromise,
}: {
  dashboardPromise: DashboardPromise;
}) {
  const dashboard = await dashboardPromise;
  return (
    <FacultySubmissionCard
      faculty={dashboard?.ok ? dashboard.data.faculty : undefined}
    />
  );
}

async function RecentRevisionsSection({
  dashboardPromise,
}: {
  dashboardPromise: DashboardPromise;
}) {
  const dashboard = await dashboardPromise;
  return (
    <RecentRevisionsTable
      revisions={dashboard?.ok ? dashboard.data.revisions : undefined}
    />
  );
}

// ─── Matched-dimension fallbacks (same placeholders as the route loading.tsx) ─

const placeholderFaculty = Array.from({ length: 4 }, (_, i) => ({
  id: `loading-${i}`,
  name: "Jane Doe",
  initials: "JD",
  coursesAssigned: 3,
  submissionPercentage: 50,
}));

const placeholderRevisions = Array.from({ length: 5 }, (_, i) => ({
  id: `loading-${i}`,
  course: "IT 101",
  faculty: "Jane Doe",
  lastModified: "Aug 04, 2026",
  status: "Pending Review" as const,
  actionLabel: "Review",
  actionHref: "#",
}));

type ProgramChairDashboardProps = {
  queuePromise: QueuePromise;
  dashboardPromise: DashboardPromise;
};

export default function ProgramChairDashboard({
  queuePromise,
  dashboardPromise,
}: ProgramChairDashboardProps) {
  return (
    <AppPageShell>
      <SubmissionDeadlineNotice />
      <ProgramChairDashboardAnimatedLayout
        repositoryCard={<CourseRepositoryCard />}
        complianceCard={
          <Suspense
            fallback={
              <PhantomSkeleton>
                <ProgramComplianceCard />
              </PhantomSkeleton>
            }
          >
            <ProgramComplianceSection queuePromise={queuePromise} />
          </Suspense>
        }
        facultyCard={
          <Suspense
            fallback={
              <PhantomSkeleton>
                <FacultySubmissionCard faculty={placeholderFaculty} />
              </PhantomSkeleton>
            }
          >
            <FacultySubmissionSection dashboardPromise={dashboardPromise} />
          </Suspense>
        }
        revisionsTable={
          <Suspense
            fallback={
              <PhantomSkeleton>
                <RecentRevisionsTable revisions={placeholderRevisions} />
              </PhantomSkeleton>
            }
          >
            <RecentRevisionsSection dashboardPromise={dashboardPromise} />
          </Suspense>
        }
      />
    </AppPageShell>
  );
}
