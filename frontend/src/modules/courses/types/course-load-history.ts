export type CourseLoadHistoryInstructor = {
  id: string;
  userId: string | null;
  name: string;
  siasCode: string | null;
};

export type CourseLoadHistoryRow = {
  id: string;
  periodCode: string;
  academicYear: string;
  semester: string;
  programId: string;
  programName: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  yearLevel: number[];
  capturedAt: string;
  instructors: CourseLoadHistoryInstructor[];
};

export type CourseLoadHistoryPeriod = {
  periodCode: string | null;
  academicYear: string;
  semester: string;
  courseCount: number;
  capturedAt: string | null;
};

export type CourseLoadHistoryPage = {
  periods: CourseLoadHistoryPeriod[];
  selectedPeriod: CourseLoadHistoryPeriod | null;
  rows: CourseLoadHistoryRow[];
  total: number;
  page: number;
  pageSize: number;
};
