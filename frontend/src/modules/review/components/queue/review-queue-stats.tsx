"use client";

import { motion } from "motion/react";
import { cardItem, staggerContainer } from "@/shared/lib/animations";
import { StatCard } from "@/shared/components/data-display/stat-card";
import {
  IconHourglass,
  IconClipboardText,
  IconCircleCheck,
} from "@tabler/icons-react";

// ─── Stat card config ─────────────────────────────────────────────────────────

interface StatConfig {
  icon: React.ElementType;
  label: string;
  cardClass: string;
  iconBgClass: string;
  iconColorClass: string;
}

const STAT_CONFIGS: StatConfig[] = [
  {
    icon: IconHourglass,
    label: "Pending Review",
    cardClass: "bg-chart-3/10 border-chart-3/20",
    iconBgClass: "bg-chart-3/25",
    iconColorClass: "text-chart-3",
  },
  {
    icon: IconClipboardText,
    label: "Under Revision",
    cardClass: "bg-primary/10 border-primary/20",
    iconBgClass: "bg-primary/20",
    iconColorClass: "text-primary",
  },
  {
    icon: IconCircleCheck,
    label: "Approved (YTD)",
    cardClass: "bg-chart-2/10 border-chart-2/20",
    iconBgClass: "bg-chart-2/20",
    iconColorClass: "text-chart-2",
  },
];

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
      {STAT_CONFIGS.map((config, i) => (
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
