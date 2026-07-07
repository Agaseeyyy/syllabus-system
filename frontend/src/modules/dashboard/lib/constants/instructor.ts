import type { SyllabiCard } from "@/modules/dashboard/types/instructor";

export const progressColorMap: Record<SyllabiCard["color"], string> = {
  primary:
    "[&_[data-slot=progress]]:bg-primary/20 [&_[data-slot=progress-indicator]]:bg-primary",
  "chart-1":
    "[&_[data-slot=progress]]:bg-chart-1/20 [&_[data-slot=progress-indicator]]:bg-chart-1",
  "chart-2":
    "[&_[data-slot=progress]]:bg-chart-2/20 [&_[data-slot=progress-indicator]]:bg-chart-2",
  "chart-3":
    "[&_[data-slot=progress]]:bg-chart-3/20 [&_[data-slot=progress-indicator]]:bg-chart-3",
  "chart-4":
    "[&_[data-slot=progress]]:bg-chart-4/20 [&_[data-slot=progress-indicator]]:bg-chart-4",
  secondary:
    "[&_[data-slot=progress]]:bg-secondary/20 [&_[data-slot=progress-indicator]]:bg-secondary",
  destructive:
    "[&_[data-slot=progress]]:bg-destructive/20 [&_[data-slot=progress-indicator]]:bg-destructive",
};

export const completionColorMap: Record<SyllabiCard["color"], string> = {
  primary: "text-primary",
  "chart-1": "text-chart-1",
  "chart-2": "text-chart-2",
  "chart-3": "text-chart-3",
  "chart-4": "text-chart-4",
  secondary: "text-secondary-foreground",
  destructive: "text-destructive-foreground",
};
