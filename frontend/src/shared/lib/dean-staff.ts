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

export const DEAN_STAFF_FINALIZATION_QUEUE: DeanStaffQueueItem[] = [
  {
    id: "cs-302",
    courseCode: "CS 302",
    courseTitle: "Artificial Intelligence Ethics",
    facultyName: "Prof. A. Santos",
    facultyInitials: "AS",
    program: "BSCS",
    approvalDate: "Oct 24, 2023",
    dashboardStatus: "PC Approved",
    finalizationStatus: "Awaiting Format",
    dashboardActions: ["watermark", "preview"],
    queueActions: ["format", "watermark"],
  },
  {
    id: "ite-204",
    courseCode: "ITE 204",
    courseTitle: "Data Structures & Algorithms",
    facultyName: "Dr. R. Valdez",
    facultyInitials: "RV",
    program: "BSIT",
    approvalDate: "Oct 23, 2023",
    dashboardStatus: "PC Approved",
    finalizationStatus: "Awaiting Format",
    dashboardActions: ["watermark", "preview"],
    queueActions: ["format", "watermark"],
  },
  {
    id: "is-101",
    courseCode: "IS 101",
    courseTitle: "Fundamentals of IS",
    facultyName: "Prof. M. Lee",
    facultyInitials: "ML",
    program: "BSIS",
    approvalDate: "Oct 23, 2023",
    dashboardStatus: "Processing",
    finalizationStatus: "In Review",
    dashboardActions: ["preview"],
    queueActions: ["preview"],
  },
  {
    id: "cs-401",
    courseCode: "CS 401",
    courseTitle: "Machine Learning Foundations",
    facultyName: "Prof. K. Tan",
    facultyInitials: "KT",
    program: "BSCS",
    approvalDate: "Oct 22, 2023",
    dashboardStatus: "PC Approved",
    finalizationStatus: "Awaiting Format",
    dashboardActions: ["watermark", "preview"],
    queueActions: ["format", "watermark"],
  },
  {
    id: "ite-102",
    courseCode: "ITE 102",
    courseTitle: "Computer Programming 1",
    facultyName: "Dr. D. Ramos",
    facultyInitials: "DR",
    program: "BSIT",
    approvalDate: "Oct 21, 2023",
    dashboardStatus: "PC Approved",
    finalizationStatus: "Awaiting Format",
    dashboardActions: ["watermark", "preview"],
    queueActions: ["format", "watermark"],
  },
];
