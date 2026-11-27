import {
  IconCircleCheckFilled,
  IconAlertCircle,
  IconRefresh,
  IconClockHour4,
  IconArchive,
  IconPencil,
  IconCircleFilled,
} from "@tabler/icons-react";
import { Badge } from "@/shared/components/ui/badge";
import { BotIcon } from "lucide-react";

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
  // ── Repository statuses ──
  | "In Repository"
  | "Checked"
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
  variant?: "outline" | "muted";
  tint?: "primary" | "chart-1" | "chart-2" | "chart-3" | "chart-4" | "chart-5" | "destructive";
  semibold?: boolean;
  label: string;
};

const variantConfig: Record<StatusVariant, BadgeConfig> = {
  "In Repository": {
    icon: <IconArchive className="size-3 shrink-0" />,
    tint: "chart-3",
    label: "In Repository",
  },
  Checked: {
    icon: <IconCircleCheckFilled className="size-3 shrink-0" />,
    tint: "chart-2",
    label: "Checked",
  },
  Approved: {
    icon: <IconCircleCheckFilled className="size-3 shrink-0" />,
    tint: "chart-2",
    label: "Approved",
  },
  "Pending Review": {
    icon: <IconClockHour4 className="size-3 shrink-0" />,
    tint: "chart-3",
    // Short label: "Pending Review" crowds tight card headers (course/programPlan cards).
    label: "Pending",
  },
  "Re-submission": {
    icon: <IconRefresh className="size-3 shrink-0" />,
    tint: "primary",
    label: "Re-submission",
  },
  Escalated: {
    icon: <IconAlertCircle className="size-3 shrink-0" />,
    tint: "destructive",
    label: "Escalated",
  },
  "Revision Req.": {
    icon: <IconAlertCircle className="size-3 shrink-0" />,
    tint: "destructive",
    label: "Revision Needed",
  },
  "Revision Needed": {
    icon: <IconAlertCircle className="size-3 shrink-0" />,
    tint: "destructive",
    label: "Revision Needed",
  },
  Draft: {
    icon: <IconPencil className="size-3 shrink-0" />,
    variant: "muted",
    label: "Draft",
  },
  Active: {
    icon: <IconCircleFilled className="size-2 shrink-0" />,
    tint: "chart-2",
    label: "Active",
  },
  Archived: {
    icon: <IconArchive className="size-3 shrink-0" />,
    tint: "chart-3",
    label: "Archived",
  },
  "System Online": {
    icon: <IconCircleFilled className="size-2 shrink-0 text-chart-2" />,
    variant: "muted",
    label: "System Online",
  },
  "System Offline": {
    icon: <IconCircleFilled className="size-2 shrink-0 text-destructive" />,
    variant: "muted",
    label: "System Offline",
  },
  "AI Assisted": {
    icon: <BotIcon className="size-3 shrink-0" />,
    tint: "primary",
    semibold: true,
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

export function StatusBadge({ status, shape = "default", className }: StatusBadgeProps) {
  const config = variantConfig[status as StatusVariant];

  const size = shape === "pill" ? "pill" : undefined;

  // Graceful fallback for unknown statuses
  if (!config) {
    return (
      <Badge variant="muted" size={size} className={className}>
        <span className="size-2 rounded-full bg-muted-foreground/50 shrink-0" />
        {status}
      </Badge>
    );
  }

  return (
    <Badge
      variant={config.variant ?? "outline"}
      tint={config.tint}
      semibold={config.semibold}
      size={size}
      className={className}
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
  color?: "primary" | "chart-1" | "chart-2" | "chart-3" | "chart-4" | "secondary" | "destructive";
  className?: string;
}

export function CourseCodeBadge({ code, color = "secondary", className }: CourseCodeBadgeProps) {
  if (color === "secondary") {
    return (
      <Badge variant="secondary" mono bold size="pill" className={className}>
        {code}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" tint={color} mono bold size="pill" className={className}>
      {code}
    </Badge>
  );
}
