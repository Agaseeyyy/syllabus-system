import type { RepositoryItem } from "@/modules/repository/types/repository";

// ─── Instructor avatar color map ──────────────────────────────────────────────

export const avatarColorMap: Record<
  RepositoryItem["instructors"][number]["instructorColor"],
  string
> = {
  primary: "bg-primary text-primary-foreground",
  "chart-2": "bg-chart-2 text-foreground",
  "chart-3": "bg-chart-3 text-foreground",
  "chart-4": "bg-chart-4 text-foreground",
};