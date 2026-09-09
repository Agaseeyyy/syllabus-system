export type FacultyMember = {
  id: string;
  initials: string;
  name: string;
  email: string;
  role: string;
  image?: string | null;
  assignedCourses: string[];
  hiddenCourseCount?: number;
  completedCourses: number;
  totalCourses: number;
  progress: number;
};
