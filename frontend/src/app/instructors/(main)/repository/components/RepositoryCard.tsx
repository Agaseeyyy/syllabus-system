"use client";

import { motion } from "motion/react";
import { CalendarDays, Eye, GitCompare, FileEdit, Trash2 } from "lucide-react";
import { CourseCodeBadge, StatusBadge } from "@/components/status-badge";
import { ActionMenu } from "@/components/action-menu";
import { cn } from "@/lib/utils";
import type { RepositoryItem } from "../types";
import type { ActionMenuItem } from "@/components/action-menu";
import { cardItem } from "@/lib/animations";

// ─── Instructor avatar color map ──────────────────────────────────────────────

const avatarColorMap: Record<
  RepositoryItem["instructors"][number]["instructorColor"],
  string
> = {
  primary: "bg-primary text-primary-foreground",
  "chart-2": "bg-chart-2 text-white",
  "chart-3": "bg-chart-3 text-white",
  "chart-4": "bg-chart-4 text-white",
};

// ─── Menu items ───────────────────────────────────────────────────────────────

const archiveMenuItems: ActionMenuItem[] = [
  { type: "item", label: "View", icon: Eye },
  { type: "item", label: "Compare", icon: GitCompare },
  { type: "item", label: "Use as Draft", icon: FileEdit },
  { type: "separator" },
  { type: "item", label: "Delete", icon: Trash2, variant: "destructive" },
];

// ─── Props ────────────────────────────────────────────────────────────────────

type RepositoryCardProps = {
  item: RepositoryItem;
};

// ─── Component ────────────────────────────────────────────────────────────────

export function RepositoryCard({ item }: RepositoryCardProps) {
  return (
    <motion.div
      variants={cardItem}
      whileHover={{
        y: -3,
        scale: 1.02,
        boxShadow: "0 8px 24px rgba(0,0,0,0.08)",
      }}
      whileTap={{ scale: 0.98 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-xs cursor-default"
    >
      {/* ── Row 1: course code badge + action menu ── */}
      <div className="flex items-center justify-between gap-2">
        <CourseCodeBadge code={item.courseCode} />
        <ActionMenu items={archiveMenuItems} triggerClassName="size-6 -mr-1" />
      </div>

      {/* ── Course title ── */}
      <h3 className="truncate text-base font-semibold text-foreground leading-snug">
        {item.title}
      </h3>

      {/* ── Semester ── */}
      <div className="flex items-center gap-1.5">
        <CalendarDays className="size-3 shrink-0 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">{item.semester}</span>
      </div>

      {/* ── Row 2: instructor avatar + status badge ── */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center -space-x-1">
          {item.instructors.length > 0 ? (
            item.instructors.map((instructor) => (
              <div
                key={instructor.id}
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold uppercase leading-none ring-2 ring-card",
                  avatarColorMap[instructor.instructorColor],
                )}
                aria-label={`Instructor initials: ${instructor.instructorInitials}`}
                title={instructor.name}
              >
                {instructor.instructorInitials}
              </div>
            ))
          ) : (
            <div
              className="flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold uppercase leading-none ring-2 ring-card bg-muted text-muted-foreground"
              title="No instructor assigned"
            >
              NA
            </div>
          )}
        </div>
        <StatusBadge status={item.status} />
      </div>
    </motion.div>
  );
}
