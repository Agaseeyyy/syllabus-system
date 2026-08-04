import {
  IconHourglass,
  IconCircleCheck,
} from "@tabler/icons-react";

import type {
  ReviewQueueStatus,
} from "@/modules/review/types/queue";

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