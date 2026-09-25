import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { Skeleton } from "@/shared/components/ui/skeleton";

// Matches AdminDashboard's grid: four stat cards, two info cards, one wide
// activity list. Titles and descriptions are the same static strings the real
// cards render, so only the values pulse.
const STAT_TITLES = ["Total Users", "Syllabi", "Books Stored", "Active Templates"];

export default function AdminDashboardLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {STAT_TITLES.map((title) => (
              <DashboardCard key={title} title={title}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <Skeleton className="h-9 w-16" />
                    <Skeleton className="h-3 w-40" />
                  </div>
                  <Skeleton className="size-10 shrink-0" />
                </div>
              </DashboardCard>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <DashboardCard
              title="AI Provider"
              description="Active LLM used for syllabus generation"
              action={<Skeleton className="h-5 w-24" />}
            >
              <div className="flex items-center gap-3">
                <Skeleton className="size-10 shrink-0" />
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-32" />
                </div>
              </div>
            </DashboardCard>

            <DashboardCard title="Book Sync" description="Most recent repository sync job">
              <div className="flex items-center gap-3">
                <Skeleton className="size-10 shrink-0" />
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-44" />
                </div>
              </div>
            </DashboardCard>
          </div>

          <DashboardCard
            title="Recent System Activity"
            description="Latest audited operations across the system"
          >
            <ul className="flex flex-col divide-y">
              {Array.from({ length: 5 }).map((_, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <Skeleton className="size-3.5 shrink-0" />
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-5 w-16 shrink-0" />
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Skeleton className="hidden h-3 w-28 sm:block" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </li>
              ))}
            </ul>
          </DashboardCard>
        </div>
      </PhantomSkeleton>
    </AppPageShell>
  );
}
