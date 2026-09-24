"use client";

import { BookOpen, Cpu, Layers, Users } from "lucide-react";

import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import { Progress } from "@/shared/components/ui/progress";
import type { SyncMonitorSnapshot } from "@/modules/admin/actions/get-sync-monitor.action";

export function BookSyncStatCards({ snapshot }: { snapshot: SyncMonitorSnapshot }) {
  const { stats } = snapshot.overview;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <DashboardCard
        title="Books Stored"
        description="Total indexed repository items"
        action={<BookOpen className="size-4 text-muted-foreground" />}
      >
        <span className="text-3xl font-semibold tracking-tight tabular-nums">
          {stats.totalBooks.toLocaleString()}
        </span>
      </DashboardCard>

      <DashboardCard
        title="Text Chunks"
        description="Searchable content segments"
        action={<Layers className="size-4 text-muted-foreground" />}
      >
        <span className="text-3xl font-semibold tracking-tight tabular-nums">
          {stats.totalChunks.toLocaleString()}
        </span>
      </DashboardCard>

      <DashboardCard
        title="Authors Indexed"
        description="Unique book contributors"
        action={<Users className="size-4 text-muted-foreground" />}
      >
        <span className="text-3xl font-semibold tracking-tight tabular-nums">
          {stats.totalAuthors.toLocaleString()}
        </span>
      </DashboardCard>

      <DashboardCard
        title="Embedding Coverage"
        description={`${stats.booksWithEmbedding.toLocaleString()} of ${stats.totalBooks.toLocaleString()} books`}
        action={<Cpu className="size-4 text-muted-foreground" />}
      >
        <div className="flex flex-col gap-2">
          <span className="text-3xl font-semibold tracking-tight tabular-nums">
            {stats.embeddingCoveragePct}%
          </span>
          <Progress value={stats.embeddingCoveragePct} className="h-2" />
        </div>
      </DashboardCard>
    </div>
  );
}
