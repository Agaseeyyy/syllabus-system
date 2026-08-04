export type DeanStaffDashboardStatus = "PC Approved" | "Processing";
export type DeanStaffFinalizationStatus = "Awaiting Format" | "In Review";
export type DeanStaffDashboardAction = "watermark" | "preview";
export type DeanStaffQueueAction = "format" | "watermark" | "preview";

export type DeanStaffQueueItem = {
  id: string;
  courseCode: string;
  courseTitle: string;
  facultyName: string;
  facultyInitials: string;
  program: string;
  approvalDate: string;
  dashboardStatus: DeanStaffDashboardStatus;
  finalizationStatus: DeanStaffFinalizationStatus;
  dashboardActions: DeanStaffDashboardAction[];
  queueActions: DeanStaffQueueAction[];
};
