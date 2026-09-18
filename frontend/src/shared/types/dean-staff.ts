export type DeanStaffCheckStatus = "Awaiting Check" | "Checked";
export type DeanStaffDashboardStatus = "PC Approved";
export type DeanStaffDashboardAction = "preview";
export type DeanStaffQueueAction = "preview";

/** Check-status tabs for the print queue, mirroring the review-queue tabs.
 * Lives here (not in the data module) so client components can import it
 * without pulling in the "server-only" fetcher. */
export const CHECK_STATUS_TABS = [
  { value: "pending", label: "Awaiting Check" },
  { value: "checked", label: "Checked" },
  { value: "all", label: "All" },
] as const;

export type CheckStatusFilter = (typeof CHECK_STATUS_TABS)[number]["value"];

export type DeanStaffQueueItem = {
  id: string;
  courseCode: string;
  courseTitle: string;
  facultyName: string;
  facultyInitials: string;
  facultyImage?: string | null;
  program: string;
  approvalDate: string;
  checkStatus: DeanStaffCheckStatus;
  dashboardStatus: DeanStaffDashboardStatus;
  dashboardActions: DeanStaffDashboardAction[];
  queueActions: DeanStaffQueueAction[];
};
