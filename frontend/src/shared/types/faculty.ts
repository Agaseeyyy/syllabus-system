export type FacultyMember = {
  id: string;
  initials: string;
  name: string;
  email: string;
  role: string;
  image?: string | null;
  /** Reviewer's admin-assigned program code, from `User.programId`. */
  programId: string | null;
  assignedCourses: string[];
  hiddenCourseCount?: number;
  completedCourses: number;
  totalCourses: number;
  progress: number;
};
