import {
  IconUsers,
  IconFileText,
  IconBooks,
  IconLayout2,
} from "@tabler/icons-react";
import { Activity, Cpu, DatabaseBackup } from "lucide-react";

import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import { Badge } from "@/shared/components/ui/badge";
import { Status, StatusIndicator, StatusLabel } from "@/shared/components/ui/status";
import type { AdminOverview } from "@/modules/admin/data/get-admin-overview";

// Server Component: purely presentational, no client hooks. All timestamps are
// precomputed as strings with an explicit locale + timezone (no clock reads or
// default-locale formatting) so the render is deterministic and prerender-safe.
const timestampFmt = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Manila",
});

function formatTimestamp(iso: string): string {
  return timestampFmt.format(new Date(iso));
}

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Admin",
  INSTRUCTOR: "Instructor",
  PC: "Program Chair",
  STAFF: "Dean Staff",
};

function StatCard({
  icon,
  title,
  value,
  subtitle,
}: {
  icon: React.ReactNode;
  title: string;
  value: string | number;
  subtitle?: string;
}) {
  return (
    <DashboardCard title={title}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
            {value}
          </span>
          {subtitle ? (
            <span className="text-xs text-muted-foreground">{subtitle}</span>
          ) : null}
        </div>
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {icon}
        </div>
      </div>
    </DashboardCard>
  );
}

function formatJobTime(startedAt: string, finishedAt: string | null): string {
  if (!finishedAt) return `Started ${formatTimestamp(startedAt)}`;
  const mins = Math.max(
    1,
    Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 60_000)
  );
  return `Started ${formatTimestamp(startedAt)} · ${mins} min`;
}

export function AdminDashboard({ data }: { data: AdminOverview }) {
  const { stats, llm, bookSync, recentAudit } = data;

  const roleBreakdown = Object.entries(stats.usersByRole)
    .filter(([, count]) => count > 0)
    .map(([role, count]) => `${ROLE_LABELS[role] ?? role}: ${count}`)
    .join(" · ");

  const syllabusBreakdown = Object.entries(stats.syllabiByStatus)
    .map(([status, count]) => `${status.toLowerCase()}: ${count}`)
    .join(" · ");

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={<IconUsers className="size-5" />}
          title="Total Users"
          value={stats.totalUsers}
          subtitle={roleBreakdown || "No users registered."}
        />
        <StatCard
          icon={<IconFileText className="size-5" />}
          title="Syllabi"
          value={stats.totalSyllabi}
          subtitle={syllabusBreakdown || "No syllabi created."}
        />
        <StatCard
          icon={<IconBooks className="size-5" />}
          title="Books Stored"
          value={stats.totalBooks.toLocaleString("en-US")}
          subtitle={
            stats.runningSyncJobs > 0
              ? `${stats.runningSyncJobs} sync jobs running`
              : "Repository content"
          }
        />
        <StatCard
          icon={<IconLayout2 className="size-5" />}
          title="Active Templates"
          value={stats.activeTemplates}
          subtitle="Export templates"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DashboardCard
          title="AI Provider"
          description="Active LLM used for syllabus generation"
          action={
            <Badge variant={llm.isCustom ? "default" : "secondary"}>
              {llm.isCustom ? "Custom override" : "Env defaults"}
            </Badge>
          }
        >
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Cpu className="size-5" />
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="truncate text-sm font-medium text-foreground">
                {llm.provider}
                {llm.model ? ` / ${llm.model}` : ""}
              </span>
              <span className="text-xs text-muted-foreground">
                {llm.updatedAt
                  ? `Updated ${formatTimestamp(llm.updatedAt)}`
                  : "Using environment configuration"}
              </span>
            </div>
          </div>
        </DashboardCard>

        <DashboardCard
          title="Book Sync"
          description="Most recent repository sync job"
        >
          {bookSync.lastJob ? (
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <DatabaseBackup className="size-5" />
              </div>
              <div className="min-w-0 flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">
                    {bookSync.lastJob.sourceType}
                  </span>
                  <Status variant={bookSync.lastJob.status === "RUNNING" ? "info" : bookSync.lastJob.status === "FAILED" ? "error" : "success"}>
                    <StatusIndicator />
                    <StatusLabel>{bookSync.lastJob.status}</StatusLabel>
                  </Status>
                </div>
                <span className="text-xs text-muted-foreground">
                  {formatJobTime(bookSync.lastJob.startedAt, bookSync.lastJob.finishedAt)}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Never run. Trigger a sync from the Book Sync page.</p>
          )}
        </DashboardCard>
      </div>

      <DashboardCard title="Recent System Activity" description="Latest audited operations across the system">
        {recentAudit.length === 0 ? (
          <p className="text-sm text-muted-foreground">No activity recorded yet.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {recentAudit.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <div className="flex min-w-0 items-center gap-2">
                  <Activity className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate text-sm text-foreground">{entry.action}</span>
                  <Badge variant="outline" className="shrink-0">
                    {entry.entityType}
                  </Badge>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  <span className="hidden sm:inline">{entry.actor?.email ?? "system"}</span>
                  <span>{formatTimestamp(entry.createdAt)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DashboardCard>
    </div>
  );
}
