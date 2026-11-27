export type RpaSyncStats = {
  term?: string;
  facultyCached?: number;
  instructorsQueried?: number;
  failedInstructors?: number;
  subjectRows?: number;
  catalogSubjects?: number;
  coursesCreated?: number;
  coursesUpdated?: number;
  coursesSkippedManual?: number;
  coursesUnchanged?: number;
  ambiguousCourses?: number;
  placementsCreated?: number;
  placementsUpdated?: number;
  placementsUnchanged?: number;
  placementsSkipped?: number;
  ambiguousCurricula?: number;
  assignments?: number;
  assignmentsCreated?: number;
  assignmentsUpdated?: number;
  assignmentsUnchanged?: number;
  assignmentsDeleted?: number;
  unmatchedInstructors?: number;
  unmatchedSubjects?: number;
  unrecognizedRows?: number;
  error?: string;
};

export type RpaSyncStatus = {
  config: {
    enabled: boolean;
    cronExpression: string;
    timezone: string;
    department: string;
    level: string;
    lastFacultySyncAt: string | null;
  };
  lastRunAt: string | null;
  lastStatus: string | null;
  lastStats: RpaSyncStats | null;
  facultyCount: number;
  managedCourses: number;
  manualCourses: number;
};

export type RpaSyncReport = {
  mode: "apply";
  term: { periodCode: string; academicYear: string; semester: string };
  department: string;
  level: string;
  fullSnapshot: boolean;
  stats: RpaSyncStats;
  failedInstructors: { code: string; reason: string }[];
  ambiguousCourses: { code: string; title: string | null; candidates: string[] }[];
  placementSkipped: { code: string; section: string | null; reason: string }[];
  ambiguousCurricula: { programId: string; candidates: string[] }[];
  unmatchedInstructors: { code: string | null; name: string | null; reason: string }[];
  unmatchedSubjects: { code: string; section: string | null; reason: string }[];
};
