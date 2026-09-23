import "server-only";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { SyllabusRevision } from "@/modules/dashboard/types/revisions";
import { API_BASE_URL } from "@/shared/lib/api";
import { getInitials } from "@/shared/utils/initials";
import { relativeTime } from "@/shared/utils/relative-time";

export interface FacultySubmissionMember {
  id: string;
  name: string;
  initials: string;
  coursesAssigned: number;
  submissionPercentage: number;
}

interface BackendFaculty {
  id: string;
  name: string;
  title: string;
  email: string;
  assignedCourses: string[];
  totalCourses: number;
  approvedCount: number;
  progress: number;
}

type BackendRevisionStatus = "PENDING" | "REVISION" | "APPROVED" | "DRAFT";

interface BackendRevision {
  id: string;
  status: BackendRevisionStatus;
  courseCode: string;
  courseTitle: string;
  facultyName: string;
  updatedAt: string;
}

interface BackendDashboardPayload {
  faculty: BackendFaculty[];
  recentRevisions: BackendRevision[];
}

type NonDraftRevision = BackendRevision & {
  status: Exclude<BackendRevisionStatus, "DRAFT">;
};

export type GetProgramChairDashboardResult =
  | {
      ok: true;
      data: {
        faculty: FacultySubmissionMember[];
        revisions: SyllabusRevision[];
      };
    }
  | { ok: false; error: string };

const REVISION_ACTIONS: Record<
  Exclude<BackendRevisionStatus, "DRAFT">,
  (id: string) => {
    status: SyllabusRevision["status"];
    actionLabel: string;
    actionHref: string;
  }
> = {
  PENDING: (id) => ({
    status: "Pending Review",
    actionLabel: "Review",
    actionHref: `/program-chair/review-queue/${id}`,
  }),
  REVISION: (id) => ({
    status: "Revision Req.",
    actionLabel: "Details",
    actionHref: `/program-chair/review-queue/${id}`,
  }),
  APPROVED: () => ({
    status: "Approved",
    actionLabel: "View",
    actionHref: "/program-chair/repository",
  }),
};

export const getProgramChairDashboard = cache(
  async (): Promise<GetProgramChairDashboardResult> => {
    const user = await requireUser([ROLES.PC]);
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const cookieHeader = (await headers()).get("cookie") ?? "";
      const res = await fetch(`${API_BASE_URL}/v1/dashboard/pc`, {
        headers: { cookie: cookieHeader },
        cache: "no-store",
      });

      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch dashboard: ${res.statusText}`,
        };
      }

      const payload = (await res.json()) as BackendDashboardPayload;

      const faculty: FacultySubmissionMember[] = payload.faculty.map((f) => ({
        id: f.id,
        name: f.name,
        initials: getInitials(f.name),
        coursesAssigned: f.totalCourses,
        submissionPercentage: f.progress,
      }));

      const revisions: SyllabusRevision[] = payload.recentRevisions
        .filter(
          (revision): revision is NonDraftRevision =>
            revision.status !== "DRAFT",
        )
        .map((revision) => {
          const action = REVISION_ACTIONS[revision.status](revision.id);
          return {
            id: revision.id,
            course: `${revision.courseCode} - ${revision.courseTitle}`,
            faculty: revision.facultyName,
            lastModified: relativeTime(revision.updatedAt),
            status: action.status,
            actionLabel: action.actionLabel,
            actionHref: action.actionHref,
          };
        });

      return { ok: true, data: { faculty, revisions } };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
