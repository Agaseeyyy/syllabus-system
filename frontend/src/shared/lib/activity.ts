// ─── Shared Activity Types ────────────────────────────────────────────────────

export type ActivityAction =
  | "created"
  | "edited"
  | "submitted"
  | "approved"
  | "revision_requested"
  | "downloaded";

export type RecentActivity = {
  id: string;
  action: ActivityAction;
  courseCode: string;
  courseTitle: string;
  timestamp: string;
  actor: string;
};

// ─── Activity Config ──────────────────────────────────────────────────────────

export type ActivityConfig = {
  iconName: string;
  iconClass: string;
  bgClass: string;
  label: string;
};

export const activityConfig: Record<ActivityAction, ActivityConfig> = {
  created: {
    iconName: "FilePlus",
    iconClass: "text-primary",
    bgClass: "bg-primary/10",
    label: "Created",
  },
  edited: {
    iconName: "FileEdit",
    iconClass: "text-chart-3",
    bgClass: "bg-chart-3/10",
    label: "Edited",
  },
  submitted: {
    iconName: "SendHorizonal",
    iconClass: "text-chart-4",
    bgClass: "bg-chart-4/10",
    label: "Submitted for Review",
  },
  approved: {
    iconName: "CheckCircle2",
    iconClass: "text-chart-2",
    bgClass: "bg-chart-2/10",
    label: "Approved",
  },
  revision_requested: {
    iconName: "RotateCcw",
    iconClass: "text-destructive",
    bgClass: "bg-destructive/10",
    label: "Revision Requested",
  },
  downloaded: {
    iconName: "Download",
    iconClass: "text-muted-foreground",
    bgClass: "bg-muted",
    label: "Downloaded",
  },
};

// ─── Mock data (replace with API call later) ──────────────────────────────────

export const RECENT_ACTIVITIES: RecentActivity[] = [
  {
    id: "act-1",
    action: "approved",
    courseCode: "CS 302",
    courseTitle: "AI Ethics & Society",
    timestamp: "Just now",
    actor: "Dean Valdez",
  },
  {
    id: "act-2",
    action: "revision_requested",
    courseCode: "WD 102",
    courseTitle: "Web Development II",
    timestamp: "1 hour ago",
    actor: "Prof. Santos",
  },
  {
    id: "act-3",
    action: "submitted",
    courseCode: "ITE 204",
    courseTitle: "Data Structures & Algorithms",
    timestamp: "3 hours ago",
    actor: "You",
  },
  {
    id: "act-4",
    action: "edited",
    courseCode: "CCS 101",
    courseTitle: "Introduction to Computing",
    timestamp: "Yesterday",
    actor: "You",
  },
  {
    id: "act-5",
    action: "downloaded",
    courseCode: "CS 302",
    courseTitle: "AI Ethics & Society",
    timestamp: "2 days ago",
    actor: "You",
  },
  {
    id: "act-6",
    action: "created",
    courseCode: "CCS 101",
    courseTitle: "Introduction to Computing",
    timestamp: "3 days ago",
    actor: "You",
  },
];
