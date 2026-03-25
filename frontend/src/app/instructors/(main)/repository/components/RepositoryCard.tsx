"use client";

import { motion } from "motion/react";
import { CalendarDays, Eye, GitCompare, FileEdit, Trash2 } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardAction,
  CardFooter,
} from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarGroup } from "@/components/ui/avatar";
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

const menuItems: ActionMenuItem[] = [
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
    >
      <Card className="h-full">
        {/* ── Header with badge and action menu ── */}
        <CardHeader className="gap-3">
          <CardDescription>
            <CourseCodeBadge
              code={item.courseCode}
              color={item.status === "Deprecated" ? "destructive" : "chart-3"}
            />
          </CardDescription>
          <CardAction>
            <ActionMenu items={menuItems} triggerClassName="size-6 -mr-1" />
          </CardAction>

          {/* ── Course title ── */}
          <CardTitle
            className="text-base font-semibold truncate cursor-help"
            title={item.title}
          >
            {item.title}
          </CardTitle>

          {/* ── Semester ── */}
          <CardDescription className="flex items-center gap-1.5 text-xs">
            <CalendarDays className="size-3 shrink-0" />
            {item.semester}
          </CardDescription>
        </CardHeader>

        {/* ── Instructor avatars and status ── */}
        <CardFooter className="flex items-center justify-between gap-2">
          {item.instructors.length > 0 ? (
            <AvatarGroup>
              {item.instructors.map((instructor) => (
                <Avatar
                  key={instructor.id}
                  size="default"
                  title={instructor.name}
                  className="cursor-help"
                >
                  <AvatarFallback
                    className={cn(
                      "text-xs font-bold ring-2 ring-card",
                      avatarColorMap[instructor.instructorColor],
                    )}
                    title={instructor.name}
                  >
                    {instructor.instructorInitials}
                  </AvatarFallback>
                </Avatar>
              ))}
            </AvatarGroup>
          ) : (
            <Avatar size="default" className="cursor-help">
              <AvatarFallback
                className="text-xs font-bold ring-2 ring-card bg-muted text-muted-foreground"
                title="No instructor assigned"
              >
                NA
              </AvatarFallback>
            </Avatar>
          )}
          <StatusBadge status={item.status} />
        </CardFooter>
      </Card>
    </motion.div>
  );
}
