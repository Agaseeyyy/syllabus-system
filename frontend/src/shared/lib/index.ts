export {
  activityConfig,
  RECENT_ACTIVITIES,
  type ActivityAction,
  type ActivityConfig,
  type RecentActivity,
} from "./activity";
export {
  fadeSlideUp,
  staggerContainer,
  cardItem,
  tabFade,
  sectionStagger,
} from "./animations";
export {
  DEAN_STAFF_FINALIZATION_QUEUE,
  type DeanStaffDashboardAction,
  type DeanStaffDashboardStatus,
  type DeanStaffFinalizationStatus,
  type DeanStaffQueueAction,
  type DeanStaffQueueItem,
} from "./dean-staff";
export {
  getSubmissionProgressTone,
  type SubmissionProgressTone,
} from "./program-chair";
export type { ProgramOutcome } from "@/modules/templates/types/template";
export {
  cn,
  getDynamicAcademicYear,
  getInstructorInitials,
  getOrdinalSuffix,
  toSafeHeaderCase,
  toUiSyllabusStatus,
} from "./utils";
