import { CalendarDays, Eye, GitCompare, FileEdit, Trash2 } from "lucide-react";

import { CourseCodeBadge, StatusBadge } from "@/components/status-badge";
import { ActionMenu } from "@/components/action-menu";
import { cn } from "@/lib/utils";
import type { ArchiveItem } from "../types";
import type { ActionMenuItem } from "@/components/action-menu";

// ─── Instructor avatar color map ──────────────────────────────────────────────

const avatarColorMap: Record<ArchiveItem["instructorColor"], string> = {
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

interface ArchiveCardProps {
  item: ArchiveItem;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ArchiveCard({ item }: ArchiveCardProps) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-xs">
      {/* ── Row 1: course code badge + action menu ── */}
      <div className="flex items-center justify-between gap-2">
        <CourseCodeBadge code={item.courseCode} />
        <ActionMenu items={archiveMenuItems} triggerClassName="size-6 -mr-1" />
      </div>

      {/* ── Course title ── */}
      <h3 className="truncate text-base font-semibold text-foreground leading-snug">
        {item.courseTitle}
      </h3>

      {/* ── Semester ── */}
      <div className="flex items-center gap-1.5">
        <CalendarDays className="size-3 shrink-0 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">{item.semester}</span>
      </div>

      {/* ── Row 2: instructor avatar + status badge ── */}
      <div className="flex items-center justify-between gap-2">
        <div
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold uppercase leading-none",
            avatarColorMap[item.instructorColor],
          )}
          aria-label={`Instructor initials: ${item.instructorInitials}`}
        >
          {item.instructorInitials}
        </div>

        <StatusBadge status={item.status} />
      </div>
    </div>
  );
}
