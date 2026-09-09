export type DeanStaffCheckStatus = "Awaiting Check" | "Checked";
export type DeanStaffDashboardStatus = "PC Approved";
export type DeanStaffDashboardAction = "preview";
export type DeanStaffQueueAction = "preview";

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
