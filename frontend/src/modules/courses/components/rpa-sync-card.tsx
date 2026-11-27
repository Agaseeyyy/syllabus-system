"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

import { runRpaSyncAction } from "@/modules/courses/actions/run-rpa-sync.action";
import type {
  RpaSyncStats,
  RpaSyncStatus,
} from "@/modules/courses/types/rpa-sync";
import { authClient } from "@/shared/lib/auth/auth-client";
import { ROLES } from "@/shared/constants/roles";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Label } from "@/shared/components/ui/label";

type Props = {
  status: RpaSyncStatus | null;
  error?: string;
};

function formatDate(value: string | null) {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function Stat({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="rounded-lg border bg-background p-3">
      <div className="text-xl font-semibold tabular-nums">{value ?? 0}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

export function RpaSyncCard({ status, error }: Props) {
  const router = useRouter();
  const [overwrite, setOverwrite] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { data: session } = authClient.useSession();
  const isAdmin = session?.user?.role === ROLES.ADMIN;

  const stats: RpaSyncStats | null = status?.lastStats ?? null;

  function syncNow() {
    setMessage(null);
    startTransition(async () => {
      const result = await runRpaSyncAction({
        overwriteManualCourses: isAdmin && overwrite,
      });
      setMessage(
        result.ok
          ? `Sync complete: ${result.report.stats.coursesCreated ?? 0} courses created, ${result.report.stats.rosterLinksAdded ?? 0} instructors added to course rosters.`
          : result.error,
      );
      if (result.ok) router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>SIAS sync</CardTitle>
        <CardDescription>
          Courses, program placements, and course instructor rosters. Prerequisites
          and co-requisites are not synced.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4">
          {error || !status ? (
            <p className="text-sm text-muted-foreground">
              {error ?? "Sync status is unavailable."}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
                <span>
                  Last run: <strong>{formatDate(status.lastRunAt)}</strong>
                </span>
                {stats?.term ? (
                  <span>
                    Term: <strong>{stats.term}</strong>
                  </span>
                ) : null}
                <span>
                  Status: <strong>{status.lastStatus ?? "Never run"}</strong>
                </span>
                <span>
                  Faculty cached: <strong>{status.facultyCount}</strong>
                </span>
                <span>
                  SIAS-managed courses: <strong>{status.managedCourses}</strong>
                </span>
                <span>
                  Manually edited: <strong>{status.manualCourses}</strong>
                </span>
              </div>

              {stats && !stats.error ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Stat label="Courses created" value={stats.coursesCreated} />
                  <Stat label="Courses updated" value={stats.coursesUpdated} />
                  <Stat label="Manual skipped" value={stats.coursesSkippedManual} />
                  <Stat label="Ambiguous codes" value={stats.ambiguousCourses} />
                  <Stat label="Placements created" value={stats.placementsCreated} />
                  <Stat label="Placements updated" value={stats.placementsUpdated} />
                  <Stat label="Placements removed" value={stats.placementsRemoved} />
                  <Stat label="Roster links added" value={stats.rosterLinksAdded} />
                  <Stat label="Unmatched instructors" value={stats.unmatchedInstructors} />
                  <Stat label="Instructors queried" value={stats.instructorsQueried} />
                  <Stat label="Failed fetches" value={stats.failedInstructors} />
                </div>
              ) : null}

              <p className="text-xs text-muted-foreground">
                Schedule: {status.config?.cronExpression ?? "0 2 * * 0"} (
                {status.config?.timezone ?? "Asia/Manila"}) ·{" "}
                {status.config?.enabled ? "Enabled" : "Disabled until reviewed"}
              </p>
            </>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={syncNow} disabled={pending} className="h-9">
              <RefreshCw className={pending ? "mr-2 size-4 animate-spin" : "mr-2 size-4"} />
              {pending ? "Syncing…" : "Sync now"}
            </Button>
            {isAdmin ? (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="sias-overwrite-manual"
                  checked={overwrite}
                  onCheckedChange={(value) => setOverwrite(value === true)}
                  disabled={pending}
                />
                <Label htmlFor="sias-overwrite-manual">
                  Overwrite manual course edits for this run
                </Label>
              </div>
            ) : null}
          </div>

          {message ? (
            <p className="text-sm text-muted-foreground">{message}</p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
