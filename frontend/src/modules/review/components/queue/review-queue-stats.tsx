"use client";

import { StatCard } from "@/shared/components/data-display/stat-card";

import { REVIEW_QUEUE_STAT_CONFIGS } from "@/modules/review/lib/constants";

// ─── Props ────────────────────────────────────────────────────────────────────

interface ReviewQueueStatsProps {
  pendingCount?: number;
  approvedYtdCount?: number;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ReviewQueueStats({
  pendingCount = 0,
  approvedYtdCount = 0,
}: ReviewQueueStatsProps) {
  const counts = [pendingCount, approvedYtdCount];

  return (
    <div className="grid grid-cols-1 gap-4 @md/main:grid-cols-2">
      {REVIEW_QUEUE_STAT_CONFIGS.map((config, i) => (
        <div key={config.label}>
          <StatCard
            value={counts[i]}
            label={config.label}
            icon={config.icon}
            cardClassName={config.cardClass}
            iconContainerClassName={config.iconBgClass}
            iconClassName={config.iconColorClass}
          />
        </div>
      ))}
    </div>
  );
}
