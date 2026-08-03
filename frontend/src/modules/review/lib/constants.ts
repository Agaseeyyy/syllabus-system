import type { ElementType } from "react";

import {
  BadgeInfo,
  Droplets,
  FolderSync,
} from "lucide-react";

import {
  IconHourglass,
  IconCircleCheck,
} from "@tabler/icons-react";

import type {
  ReviewQueueStatus,
} from "@/modules/review/types/queue";
import type {
  PanelContentProps,
  WorkspaceChecklistItem,
} from "@/modules/review/types/workspace";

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
    title: "Watermarking",
    description:
      'Final documents must be watermarked with "CSPC CONTROLLED COPY" before release.',
    icon: Droplets,
    cardClassName: "border-chart-3/20 bg-chart-3/8",
    iconClassName: "text-chart-3",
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

// ─── Dean Staff Checklist ──────────────────────────────────────────────────────

export const DEAN_STAFF_CHECKLIST: WorkspaceChecklistItem[] = [
  {
    id: "margins",
    label: "ISO Standard Margins",
    description: 'Left: 1.5", Top/Bottom/Right: 1.0"',
  },
  {
    id: "font",
    label: "Font Consistency",
    description: "Arial 11pt body text, Arial 12pt bold headings",
  },
  {
    id: "signatory",
    label: "Signatory Alignment",
    description: "Verify spacing for Faculty, Chair, and Dean",
  },
  {
    id: "metadata",
    label: "Metadata Verification",
    description: "Header Control No. and Effective Date",
  },
];

// ─── Dean Staff Header Defaults ────────────────────────────────────────────────

export const DEAN_STAFF_HEADER_DEFAULTS = {
  courseCode: "CS 302",
  courseTitle: "AI Ethics & Society",
  draftVersion: "Draft v2.4",
  status: "PC APPROVED",
};

// ─── Program Chair Header Defaults ────────────────────────────────────────────

export const PROGRAM_CHAIR_HEADER_DEFAULTS = {
  courseCode: "ITE 304",
  courseTitle: "Software Engineering I",
  submittedBy: "Prof. A. Santos",
  draftVersion: "v1.2",
};