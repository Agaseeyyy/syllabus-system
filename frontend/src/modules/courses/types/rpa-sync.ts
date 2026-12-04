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
  placementsRemoved?: number;
  placementsSkipped?: number;
  electiveMappingsApplied?: number;
  rosterLinks?: number;
  rosterLinksAdded?: number;
  rosterLinksUnchanged?: number;
  rostersUpdated?: number;
  rostersUnchanged?: number;
  snapshotsCaptured?: number;
  unmatchedInstructors?: number;
  unmatchedSubjects?: number;
  unrecognizedRows?: number;
  error?: string;
};

export type RpaSyncReport = {
  mode: "apply";
  scope?: "instructor" | "department";
  scopeSource?: "instructor" | "discovered" | "department";
  scopePeriod?: string | null;
  scopeCodes?: number | null;
  instructorCode?: string | null;
  term: { periodCode: string; academicYear: string; semester: string };
  department: string;
  level: string;
  fullSnapshot: boolean;
  stats: RpaSyncStats;
  failedInstructors: { code: string; reason: string }[];
  ambiguousCourses: { code: string; title: string | null; candidates: string[] }[];
  placementSkipped: { code: string; section: string | null; reason: string }[];
  unmatchedInstructors: { code: string | null; name: string | null; reason: string }[];
  unmatchedSubjects: { code: string; section: string | null; reason: string }[];
  duplicateCourses?: {
    code: string;
    title: string;
    existingId: string;
    existingTitle: string;
  }[];
};

export type RpaSyncCourseCreate = {
  courseCode: string;
  title: string;
  units: number | null;
};

export type RpaSyncCourseUpdate = {
  id: string;
  courseCode: string | null;
  title: string;
  units: number;
  previousTitle: string | null;
  previousUnits: number | null;
};

export type RpaSyncCourseSkip = {
  id: string;
  courseCode: string;
  title: string;
};

export type RpaSyncProtectedSyllabus = {
  courseId: string;
  courseCode: string | null;
  syllabi: {
    id: string;
    status: "PENDING" | "APPROVED";
    academicYear: string;
    semester: string;
  }[];
};

export type RpaSyncPreview = {
  mode: "preview";
  token: string;
  expiresAt: string;
  term: { periodCode: string; academicYear: string; semester: string };
  department: string;
  level: string;
  fullSnapshot: boolean;
  scopeSource?: "instructor" | "discovered" | "department";
  scopePeriod?: string | null;
  scopeCodes?: number | null;
  stats: RpaSyncStats & {
    protectedSyllabi?: number;
    duplicateCourses?: number;
  };
  coursesToCreate: RpaSyncCourseCreate[];
  coursesToUpdate: RpaSyncCourseUpdate[];
  coursesSkippedManual: RpaSyncCourseSkip[];
  ambiguousCourses: RpaSyncReport["ambiguousCourses"];
  protectedSyllabi: RpaSyncProtectedSyllabus[];
  failedInstructors: { code: string; reason: string }[];
};
