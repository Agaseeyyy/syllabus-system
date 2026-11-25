"use server";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import { requestAdminJson } from "@/modules/admin/lib/request-admin-json";

export type SiasSyncStats = {
  facultyRows: number;
  subjectRows: number;
  normalizedSubjectRows: number;
  unrecognizedRows: number;
  coursesInPayload: number;
  coursesToCreate: number;
  coursesCreated: number;
  assignments: number;
  created: number;
  updated: number;
  unchanged: number;
  deleted: number;
  unmatchedInstructors: number;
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

export type SiasSyncReport = {
  mode: "dry-run" | "apply";
  term: {
    periodCode: string;
    academicYear: string;
    semester: string;
  };
  department: string;
  level: string;
  stats: SiasSyncStats;
  unmatchedInstructors: SiasUnmatchedInstructor[];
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
 * ADMIN again; this guard only gives the page a clean message.
 */
export async function runSiasSyncAction(
  input: SiasSyncInput,
): Promise<SiasSyncResult> {
  const user = await requireUser([ROLES.ADMIN]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only administrators can run the SIAS sync." };
  }

  const result = await requestAdminJson("/v1/admin/sias/sync", {
    method: "POST",
    body: input,
    fallbackError: (status) => `SIAS sync failed (${status}).`,
  });
  if (!result.ok) return result;

  const report = result.json.report as SiasSyncReport | undefined;
  if (!report) {
    return { ok: false, error: "The server did not return a sync report." };
  }
  return { ok: true, report };
}
