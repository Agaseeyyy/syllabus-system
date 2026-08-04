import type { ElementType } from "react";

import {
  BadgeInfo,
  FolderSync,
} from "lucide-react";

import {
  IconHourglass,
  IconCircleCheck,
} from "@tabler/icons-react";

import type {
  ReviewQueueStatus,
} from "@/modules/review/types/queue";

// ─── Queue Notes ──────────────────────────────────────────────────────────────

type QueueNote = {
  title: string;
  description: string;
  icon: ElementType;
  cardClassName: string;
  iconClassName: string;
};

export const QUEUE_NOTES: QueueNote[] = [
  {
    title: "Batch Formatting",
    description:
      "Select multiple rows to apply the college standard formatting template automatically.",
    icon: BadgeInfo,
    cardClassName: "border-primary/20 bg-primary/8",
    iconClassName: "text-primary",
  },
  {
    title: "Repository Sync",
    description:
      "Released syllabi are automatically archived in the Accreditation Repository.",
    icon: FolderSync,
    cardClassName: "border-chart-2/20 bg-chart-2/8",
    iconClassName: "text-chart-2",
  },
];

// ─── Review Queue Stat Configs ───────────────────────────────────────────────

interface StatConfig {
  icon: React.ElementType;
  label: string;
  cardClass: string;
  iconBgClass: string;
  iconColorClass: string;
}

export const REVIEW_QUEUE_STAT_CONFIGS: StatConfig[] = [
  {
    icon: IconHourglass,
    label: "Pending Review",
    cardClass: "bg-chart-3/10 border-chart-3/20",
    iconBgClass: "bg-chart-3/25",
    iconColorClass: "text-chart-3",
  },
  {
    icon: IconCircleCheck,
    label: "Approved (YTD)",
    cardClass: "bg-chart-2/10 border-chart-2/20",
    iconBgClass: "bg-chart-2/20",
    iconColorClass: "text-chart-2",
  },
];

// ─── Program Chair Header Defaults ────────────────────────────────────────────

export const PROGRAM_CHAIR_HEADER_DEFAULTS = {
  courseCode: "ITE 304",
  courseTitle: "Software Engineering I",
  submittedBy: "Prof. A. Santos",
  draftVersion: "v1.2",
};