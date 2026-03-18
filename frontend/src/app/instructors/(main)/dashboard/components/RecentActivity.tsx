"use client";

import {
  FilePlus,
  FileEdit,
  SendHorizonal,
  CheckCircle2,
  RotateCcw,
  Download,
  type LucideIcon,
} from "lucide-react";
import { CourseCodeBadge } from "@/components/status-badge";
import { cn } from "@/lib/utils";
import type { RecentActivity } from "@/lib/activity";
import { activityConfig } from "@/lib/activity";
import { motion } from "motion/react";
import { staggerContainer, cardItem } from "@/lib/animations";

// ─── Icon map ─────────────────────────────────────────────────────────────────

const iconMap: Record<string, LucideIcon> = {
  FilePlus,
  FileEdit,
  SendHorizonal,
  CheckCircle2,
  RotateCcw,
  Download,
};

// ─── Single activity card ─────────────────────────────────────────────────────

function ActivityCard({ activity }: { activity: RecentActivity }) {
  const config = activityConfig[activity.action];
  const Icon = iconMap[config.iconName];

  return (
    <motion.div
      variants={cardItem}
      whileHover={{ y: -2, scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 min-w-56 max-w-64 shrink-0 cursor-default"
    >
      {/* Icon + timestamp row */}
      <div className="flex items-center justify-between gap-2">
        <div
          className={cn(
            "flex size-8 items-center justify-center rounded-full",
            config.bgClass,
          )}
        >
          <Icon className={cn("size-3.5", config.iconClass)} />
        </div>
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {activity.timestamp}
        </span>
      </div>

      {/* Action label */}
      <div className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">
            {activity.actor}
          </span>{" "}
          {config.label.toLowerCase()}
        </span>
        <CourseCodeBadge code={activity.courseCode} className="w-fit" />
      </div>

      {/* Course title */}
      <p className="text-xs text-muted-foreground line-clamp-1 leading-relaxed">
        {activity.courseTitle}
      </p>
    </motion.div>
  );
}

// ─── RecentActivity ───────────────────────────────────────────────────────────

export interface RecentActivityProps {
  activities: RecentActivity[];
}

export function RecentActivity({ activities }: RecentActivityProps) {
  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-foreground">Recent Activity</h2>
        <span className="text-xs text-muted-foreground">
          {activities.length} events
        </span>
      </div>

      {/* Horizontal scrollable row */}
      {activities.length === 0 ? (
        <div className="flex items-center justify-center rounded-lg border border-border bg-card py-10 text-muted-foreground">
          <div className="flex flex-col items-center gap-2">
            <FilePlus className="size-8 opacity-30" />
            <p className="text-sm">No recent activity yet.</p>
          </div>
        </div>
      ) : (
        <motion.div
          className="flex gap-3 overflow-x-auto pb-1 scrollbar-hide"
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
        >
          {activities.map((activity) => (
            <ActivityCard key={activity.id} activity={activity} />
          ))}
        </motion.div>
      )}
    </div>
  );
}
