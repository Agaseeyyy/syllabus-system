import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";
import { getInitials } from "@/shared/utils/initials";
import type { FacultyMember } from "@/shared/types/faculty";

export type GetFacultyResult = ApiResult<FacultyMember[]>;

type RawUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  image?: string | null;
  assignedCourses?: string[];
  totalCourses?: number;
  approvedCount?: number;
  progress?: number;
  chairProgram?: { id: string } | null;
};

function mapToFacultyMember(user: RawUser): FacultyMember {
  return {
    id: user.id,
    initials: getInitials(user.name),
    name: user.name,
    email: user.email,
    // The system role, not `User.title` (an honorific): the role cell's select
    // and its admin badge both compare against ROLES.
    role: user.role,
    image: user.image ?? null,
    programId: user.chairProgram?.id ?? null,
    assignedCourses: user.assignedCourses ?? [],
    completedCourses: user.approvedCount ?? 0,
    totalCourses: user.totalCourses ?? 0,
    progress: user.progress ?? 0,
  };
}

export const getFaculty = cache(async (): Promise<GetFacultyResult> => {
  // Redirects when there is no session.
  await requireUser();

  // The comma-separated role list hits the stats branch of the users
  // endpoint (assigned/approved course counts). PCs teach too, so they are
  // listed alongside instructors, and so are administrators who hold
  // placements part-time: the roster reviews teaching load, not who may be
  // granted a role.
  const result = await fetchResult<{ users: RawUser[] }>(
    `${API_BASE_URL}/v1/users?role=${encodeURIComponent("INSTRUCTOR,PC,ADMIN")}`,
    "faculty",
  );
  if (!result.ok) return result;

  return { ok: true, data: result.data.users.map(mapToFacultyMember) };
});
