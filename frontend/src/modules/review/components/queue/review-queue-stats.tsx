"use client";

import { motion } from "motion/react";
import { cardItem, staggerContainer } from "@/shared/lib/animations";
import { StatCard } from "@/shared/components/data-display/stat-card";

import { REVIEW_QUEUE_STAT_CONFIGS } from "@/modules/review/lib/constants";

// ─── Props ────────────────────────────────────────────────────────────────────

interface ReviewQueueStatsProps {
  pendingCount?: number;
  underRevisionCount?: number;
  approvedYtdCount?: number;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ReviewQueueStats({
  pendingCount = 12,
  underRevisionCount = 5,
  approvedYtdCount = 89,
}: ReviewQueueStatsProps) {
  const counts = [pendingCount, underRevisionCount, approvedYtdCount];

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-1 gap-4 @md/main:grid-cols-3"
    >
      {REVIEW_QUEUE_STAT_CONFIGS.map((config, i) => (
        <motion.div
          key={config.label}
          variants={cardItem}
          whileHover={{ y: -2, scale: 1.01 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
        >
          <StatCard
            value={counts[i]}
            label={config.label}
            icon={config.icon}
            cardClassName={config.cardClass}
            iconContainerClassName={config.iconBgClass}
            iconClassName={config.iconColorClass}
          />
        </motion.div>
      ))}
    </motion.div>
  );
}
