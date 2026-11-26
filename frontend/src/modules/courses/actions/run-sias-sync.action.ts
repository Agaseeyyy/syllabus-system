"use server";

import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import { mutateResult } from "@/shared/lib/mutate-result";

export type SiasSyncStats = {
  facultyRows: number;
  queriedInstructors: number;
  subjectRows: number;
  normalizedSubjectRows: number;
  unrecognizedRows: number;
  scopedOutRows: number;
  programId: string | null;
  coursesInPayload: number;
  coursesToCreate: number;
  coursesCreated: number;
  assignments: number;
  created: number;
  updated: number;
  unchanged: number;
  deleted: number;
  unmatchedInstructors: number;
  failedInstructors: number;
  unmappedProgramUsers: number;
  unmatchedSubjects: number;
  ambiguousCurricula: number;
  placementGaps: number;
  duplicateRows: number;
};

export type SiasUnmatchedInstructor = {
  code: string | null;
  name: string | null;
  reason: string;
};

export type SiasUnmatchedSubject = {
  code: string | null;
  section: string | null;
  reason: string;
};

export type SiasPlacementGap = {
  courseCode: string | null;
  programId: string | null;
  yearLevel: number | null;
  section: string | null;
  classCode: string | null;
  reason: string;
};

export type SiasFailedInstructor = {
  code: string;
  reason: string;
};

export type SiasUnmappedProgramUser = {
  name: string;
  reason: string;
};

export type SiasSyncReport = {
  mode: "dry-run" | "apply";
  term: {
    periodCode: string;
    academicYear: string;
    semester: string;
  };
  department: string | null;
  level: string;
  programId: string | null;
  stats: SiasSyncStats;
  unmatchedInstructors: SiasUnmatchedInstructor[];
  failedInstructors: SiasFailedInstructor[];
  unmappedProgramUsers: SiasUnmappedProgramUser[];
  unmatchedSubjects: SiasUnmatchedSubject[];
  placementGaps: SiasPlacementGap[];
};

export type SiasSyncInput = {
  period: string;
  payload: unknown;
  createCourses: boolean;
  apply: boolean;
};

export type SiasSyncResult =
  | { ok: true; report: SiasSyncReport }
  | { ok: false; error: string };

/**
 * Preview or apply a captured SIAS subject-load payload. The backend enforces
 * the Program Chair role and program scope again; this guard only gives the
 * page a clean message.
 */
export async function runSiasSyncAction(
  input: SiasSyncInput,
): Promise<SiasSyncResult> {
  const user = await requireUser([ROLES.PC]);
  if (user.user.role !== ROLES.PC) {
    return { ok: false, error: "Only Program Chairs can run the SIAS sync." };
  }

  const result = await mutateResult<{ report?: SiasSyncReport }>(
    `${API_BASE_URL}/v1/sias/sync`,
    {
      method: "POST",
      body: input,
      resource: "run SIAS sync",
    },
  );
  if (!result.ok) return result;

  if (!result.json.report) {
    return { ok: false, error: "The server did not return a sync report." };
  }
  return { ok: true, report: result.json.report };
}

export type SiasLiveSyncInput = {
  period: string;
  createCourses: boolean;
  apply: boolean;
};

/**
 * Live RPA sync. The server uses its SIAS service account and queries only the
 * mapped instructors in the PC's program; no file or SIAS password is sent
 * from the browser.
 */
export async function runSiasLiveSyncAction(
  input: SiasLiveSyncInput,
): Promise<SiasSyncResult> {
  const user = await requireUser([ROLES.PC]);
  if (user.user.role !== ROLES.PC) {
    return { ok: false, error: "Only Program Chairs can run the SIAS sync." };
  }

  const result = await mutateResult<{ report?: SiasSyncReport }>(
    `${API_BASE_URL}/v1/sias/sync-live`,
    {
      method: "POST",
      body: input,
      resource: "run SIAS live sync",
    },
  );
  if (!result.ok) return result;

  if (!result.json.report) {
    return { ok: false, error: "The server did not return a sync report." };
  }
  return { ok: true, report: result.json.report };
}
