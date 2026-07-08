import type { ElementType } from "react";

import {
  BadgeInfo,
  Droplets,
  FolderSync,
} from "lucide-react";

import {
  IconHourglass,
  IconClipboardText,
  IconCircleCheck,
} from "@tabler/icons-react";

import type {
  ReviewQueueItem,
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
    icon: IconClipboardText,
    label: "Under Revision",
    cardClass: "bg-primary/10 border-primary/20",
    iconBgClass: "bg-primary/20",
    iconColorClass: "text-primary",
  },
  {
    icon: IconCircleCheck,
    label: "Approved (YTD)",
    cardClass: "bg-chart-2/10 border-chart-2/20",
    iconBgClass: "bg-chart-2/20",
    iconColorClass: "text-chart-2",
  },
];

// ─── Default Pending Approvals ────────────────────────────────────────────────

export const DEFAULT_PENDING_APPROVALS: ReviewQueueItem[] = [
  {
    id: "1",
    facultyName: "Dr. R. Alcantara",
    facultyPosition: "Assoc. Professor",
    facultyInitials: "RA",
    courseCode: "CS 401",
    courseTitle: "Software Engineering 2",
    submissionDate: "Oct 24, 2023",
    submissionTime: "10:45 AM",
    status: "Pending Review",
  },
  {
    id: "2",
    facultyName: "Prof. M. Cruz",
    facultyPosition: "Instructor I",
    facultyInitials: "MC",
    courseCode: "IT 102",
    courseTitle: "Computer Programming 1",
    submissionDate: "Oct 23, 2023",
    submissionTime: "04:20 PM",
    status: "Re-submission",
  },
  {
    id: "3",
    facultyName: "Prof. J. Santos",
    facultyPosition: "Asst. Professor",
    facultyInitials: "JS",
    courseCode: "CS 101",
    courseTitle: "Intro to Computing",
    submissionDate: "Oct 23, 2023",
    submissionTime: "09:15 AM",
    status: "Pending Review",
  },
  {
    id: "4",
    facultyName: "Prof. A. David",
    facultyPosition: "Instructor II",
    facultyInitials: "AD",
    courseCode: "IS 201",
    courseTitle: "Database Management",
    submissionDate: "Oct 22, 2023",
    submissionTime: "02:30 PM",
    status: "Pending Review",
  },
  {
    id: "5",
    facultyName: "Prof. G. Lim",
    facultyPosition: "Senior Lecturer",
    facultyInitials: "GL",
    courseCode: "ITE 305",
    courseTitle: "Systems Integration",
    submissionDate: "Oct 21, 2023",
    submissionTime: "11:00 AM",
    status: "Escalated",
  },
  {
    id: "6",
    facultyName: "Dr. R. Alcantara",
    facultyPosition: "Assoc. Professor",
    facultyInitials: "RA",
    courseCode: "CS 402",
    courseTitle: "Software Engineering 3",
    submissionDate: "Oct 20, 2023",
    submissionTime: "08:30 AM",
    status: "Pending Review",
  },
  {
    id: "7",
    facultyName: "Prof. M. Cruz",
    facultyPosition: "Instructor I",
    facultyInitials: "MC",
    courseCode: "IT 103",
    courseTitle: "Computer Programming 2",
    submissionDate: "Oct 19, 2023",
    submissionTime: "01:15 PM",
    status: "Re-submission",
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

// ─── Program Chair Checklist ───────────────────────────────────────────────────

export const PROGRAM_CHAIR_CHECKLIST: WorkspaceChecklistItem[] = [
  {
    id: "institutional",
    label: "Institutional Information",
    description:
      "Vision, Mission, and Core Values match current academic year standards.",
  },
  {
    id: "course",
    label: "Course Information",
    description:
      "Course code, title, and prerequisites are valid against curriculum map.",
  },
  {
    id: "outcomes",
    label: "Learning Outcomes",
    description:
      "3 outcomes flagged for revision. Taxonomy levels may be too low for 3rd year.",
    action: "Review Suggestions",
    badge: "AI CHECK",
  },
  {
    id: "curriculum",
    label: "Curriculum Matrix",
    description:
      "Alignment between outcomes and assessment methods is consistent.",
  },
  {
    id: "references",
    label: "References",
    description:
      "Bibliography includes at least 3 sources from the last 5 years.",
  },
  {
    id: "grading",
    label: "Grading System",
    description: "Pending verification of percentage breakdown.",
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