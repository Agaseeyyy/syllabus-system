import {
  IconCircleCheckFilled,
  IconAlertCircle,
  IconClockHour4,
  IconArchive,
  IconPencil,
  IconWand,
  IconCircleFilled,
} from "@tabler/icons-react";
import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * All recognised status/badge variants across the app.
 *
 * Syllabi statuses   : "Approved" | "Pending Review" | "Revision Needed" | "Draft"
 * Template statuses  : "Active" | "Archived"          (Draft shared)
 * System indicator   : "System Online" | "System Offline"
 * Utility            : "AI Assisted" | "Course Code"
 */
export type StatusVariant =
  // ── Syllabus workflow ──
  | "Approved"
  | "Pending Review"
  | "Re-submission"
  | "Escalated"
  | "Revision Req."
  | "Revision Needed"
  | "Draft"
  // ── Archive statuses ──
  | "Finalized"
  | "Deprecated"
  // ── Template lifecycle ──
  | "Active"
  | "Archived"
  // ── System health ──
  | "System Online"
  | "System Offline"
  // ── Utility ──
  | "AI Assisted";

// ─── Config map ───────────────────────────────────────────────────────────────

type BadgeConfig = {
  icon: React.ReactNode;
  className: string;
  label: string;
};

const variantConfig: Record<StatusVariant, BadgeConfig> = {
  Finalized: {
    icon: <IconCircleCheckFilled className="size-3 shrink-0" />,
    className: "bg-chart-2/10 border-chart-2/30 text-chart-2",
    label: "Finalized",
  },
  Deprecated: {
    icon: <IconAlertCircle className="size-3 shrink-0" />,
    className: "bg-muted/40 border-border text-muted-foreground",
    label: "Deprecated",
  },
  Approved: {
    icon: <IconCircleCheckFilled className="size-3 shrink-0" />,
    className: "bg-chart-2/10 border-chart-2/30 text-chart-2",
    label: "Approved",
  },
  "Pending Review": {
    icon: <IconClockHour4 className="size-3 shrink-0" />,
    className: "bg-chart-3/10 border-chart-3/30 text-chart-3",
    label: "Pending Review",
  },
  "Re-submission": {
    icon: <IconPencil className="size-3 shrink-0" />,
    className: "bg-primary/10 border-primary/30 text-primary",
    label: "Re-submission",
  },
  Escalated: {
    icon: <IconAlertCircle className="size-3 shrink-0" />,
    className: "bg-destructive/10 border-destructive/30 text-destructive",
    label: "Escalated",
  },
  "Revision Req.": {
    icon: <IconAlertCircle className="size-3 shrink-0" />,
    className: "bg-destructive/10 border-destructive/30 text-destructive",
    label: "Revision Req.",
  },
  "Revision Needed": {
    icon: <IconAlertCircle className="size-3 shrink-0" />,
    className: "bg-destructive/10 border-destructive/30 text-destructive",
    label: "Revision Needed",
  },
  Draft: {
    icon: <IconPencil className="size-3 shrink-0" />,
    className: "bg-muted/40 border-border text-muted-foreground",
    label: "Draft",
  },
  Active: {
    icon: <IconCircleFilled className="size-2 shrink-0" />,
    className: "bg-chart-2/10 border-chart-2/30 text-chart-2",
    label: "Active",
  },
  Archived: {
    icon: <IconArchive className="size-3 shrink-0" />,
    className: "bg-chart-3/10 border-chart-3/30 text-chart-3",
    label: "Archived",
  },
  "System Online": {
    icon: <IconCircleFilled className="size-2 shrink-0" />,
    className:
      "bg-secondary border-secondary text-muted-foreground [&>svg]:text-chart-2",
    label: "System Online",
  },
  "System Offline": {
    icon: <IconCircleFilled className="size-2 shrink-0" />,
    className:
      "bg-secondary border-secondary text-muted-foreground [&>svg]:text-destructive",
    label: "System Offline",
  },
  "AI Assisted": {
    icon: <IconWand className="size-3 shrink-0" />,
    className:
      "bg-foreground/30 border-foreground/30 text-foreground font-semibold",
    label: "AI Assisted",
  },
};

// ─── Component ────────────────────────────────────────────────────────────────

export interface StatusBadgeProps {
  /** The status/variant to display. */
  status: StatusVariant | (string & {});
  /**
   * "default" – standard badge (used in tables, cards).
   * "pill"    – fully rounded pill (used in template library & system header).
   */
  shape?: "default" | "pill";
  /** Override or extend the computed className. */
  className?: string;
}

export function StatusBadge({
  status,
  shape = "default",
  className,
}: StatusBadgeProps) {
  const config = variantConfig[status as StatusVariant];

  // Graceful fallback for unknown statuses
  if (!config) {
    return (
      <Badge
        variant="outline"
        className={cn(
          "gap-1.5 font-medium text-muted-foreground border-border",
          shape === "pill" && "rounded-full px-3 py-1",
          className,
        )}
      >
        <span className="size-2 rounded-full bg-muted-foreground/50 shrink-0" />
        {status}
      </Badge>
    );
  }

  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5 font-medium",
        config.className,
        shape === "pill" && "rounded-full px-3 py-1",
        className,
      )}
    >
      {config.icon}
      {config.label}
    </Badge>
  );
}

// ─── Convenience: Course Code Badge ──────────────────────────────────────────
// A distinct badge variant used for course codes (e.g. "CS 101").
// Not a "status" semantically, so kept as a separate export.

export interface CourseCodeBadgeProps {
  code: string;
  /** Color accent. Defaults to "primary". */
  color?:
    | "primary"
    | "chart-1"
    | "chart-2"
    | "chart-3"
    | "chart-4"
    | "secondary"
    | "destructive";
  className?: string;
}

const courseCodeColorMap: Record<
  NonNullable<CourseCodeBadgeProps["color"]>,
  string
> = {
  primary: "bg-primary/10 border-primary/30 text-primary font-bold",
  "chart-1": "bg-chart-1/10 border-chart-1/30 text-chart-1 font-bold",
  "chart-2": "bg-chart-2/10 border-chart-2/30 text-chart-2 font-bold",
  "chart-3": "bg-chart-3/10 border-chart-3/30 text-chart-3 font-bold",
  "chart-4": "bg-chart-4/10 border-chart-4/30 text-chart-4 font-bold",
  secondary: "bg-secondary border-border text-secondary-foreground font-bold",
  destructive:
    "bg-destructive/10 border-destructive/30 text-destructive font-bold",
};

export function CourseCodeBadge({
  code,
  color = "secondary",
  className,
}: CourseCodeBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-mono text-xs px-2.5 py-1 whitespace-nowrap",
        courseCodeColorMap[color],
        className,
      )}
    >
      {code}
    </Badge>
  );
}
